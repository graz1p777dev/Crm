"""Товароучет: товары, категории, бренды."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import (
    Brand,
    Category,
    Product,
    ProductBatch,
    Stock,
    StockMovement,
)
from app.services.stock_service import audit

router = APIRouter(prefix="/admin/inventory", tags=["inventory"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class ProductIn(BaseModel):
    sku: str
    name: str
    barcode: str | None = None
    description: str | None = None
    category_id: int | None = None
    brand_id: int | None = None
    supplier_id: int | None = None
    unit: str = "шт"
    purchase_price: Decimal = Decimal("0")
    retail_price: Decimal = Decimal("0")
    min_stock: Decimal = Decimal("0")
    track_expiry: bool = False
    image_url: str | None = None
    is_active: bool = True


class ProductPatch(BaseModel):
    sku: str | None = None
    name: str | None = None
    barcode: str | None = None
    description: str | None = None
    category_id: int | None = None
    brand_id: int | None = None
    supplier_id: int | None = None
    unit: str | None = None
    purchase_price: Decimal | None = None
    retail_price: Decimal | None = None
    min_stock: Decimal | None = None
    track_expiry: bool | None = None
    image_url: str | None = None
    is_active: bool | None = None


class CategoryIn(BaseModel):
    name: str
    parent_id: int | None = None
    description: str | None = None
    is_active: bool = True


class BrandIn(BaseModel):
    name: str
    description: str | None = None
    is_active: bool = True


# ── Helpers ───────────────────────────────────────────────────────────────────

def product_dict(p: Product, total_qty: Decimal | None = None, reserved: Decimal | None = None) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "barcode": p.barcode,
        "name": p.name,
        "description": p.description,
        "category_id": p.category_id,
        "category": p.category.name if p.category else None,
        "brand_id": p.brand_id,
        "brand": p.brand.name if p.brand else None,
        "supplier_id": p.supplier_id,
        "supplier": p.supplier.name if p.supplier else None,
        "unit": p.unit,
        "purchase_price": p.purchase_price,
        "cost_price": p.cost_price,
        "retail_price": p.retail_price,
        "min_stock": p.min_stock,
        "track_expiry": p.track_expiry,
        "image_url": p.image_url,
        "is_active": p.is_active,
        "total_quantity": total_qty if total_qty is not None else Decimal("0"),
        "reserved": reserved if reserved is not None else Decimal("0"),
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def get_product_or_404(db: Session, product_id: int) -> Product:
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Товар не найден")
    return product


# ── Products ──────────────────────────────────────────────────────────────────

@router.get("/products")
def list_products(
    search: str = "",
    category_id: int | None = None,
    brand_id: int | None = None,
    supplier_id: int | None = None,
    is_active: bool | None = None,
    low_stock: bool = False,
    sort: str = "name",
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = select(Product).options(
        selectinload(Product.category), selectinload(Product.brand), selectinload(Product.supplier)
    )
    if search:
        like = f"%{search}%"
        query = query.where(or_(Product.name.ilike(like), Product.sku.ilike(like), Product.barcode.ilike(like)))
    if category_id:
        query = query.where(Product.category_id == category_id)
    if brand_id:
        query = query.where(Product.brand_id == brand_id)
    if supplier_id:
        query = query.where(Product.supplier_id == supplier_id)
    if is_active is not None:
        query = query.where(Product.is_active == is_active)

    sort_map = {
        "name": Product.name,
        "sku": Product.sku,
        "price": Product.retail_price,
        "created": Product.created_at.desc(),
    }
    query = query.order_by(sort_map.get(sort, Product.name))

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    products = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()

    ids = [p.id for p in products]
    totals: dict[int, tuple[Decimal, Decimal]] = {}
    if ids:
        rows = db.execute(
            select(Stock.product_id, func.sum(Stock.quantity), func.sum(Stock.reserved))
            .where(Stock.product_id.in_(ids))
            .group_by(Stock.product_id)
        ).all()
        totals = {r[0]: (r[1] or Decimal("0"), r[2] or Decimal("0")) for r in rows}

    items = []
    for p in products:
        qty, res = totals.get(p.id, (Decimal("0"), Decimal("0")))
        if low_stock and (p.min_stock or Decimal("0")) > 0 and (qty - res) > p.min_stock:
            continue
        items.append(product_dict(p, qty, res))
    return {"items": items, "total": total, "page": page, "per_page": per_page}


@router.get("/products/barcode/{code}")
def product_by_barcode(code: str, db: Session = Depends(get_db)) -> dict:
    product = db.scalars(
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.supplier))
        .where(or_(Product.barcode == code, Product.sku == code))
    ).first()
    if not product:
        raise HTTPException(status_code=404, detail="Товар со штрих-кодом не найден")
    return product_dict(product)


@router.get("/products/{product_id}")
def get_product(product_id: int, db: Session = Depends(get_db)) -> dict:
    product = db.scalars(
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand), selectinload(Product.supplier))
        .where(Product.id == product_id)
    ).first()
    if not product:
        raise HTTPException(status_code=404, detail="Товар не найден")

    stocks = db.scalars(
        select(Stock).options(selectinload(Stock.warehouse)).where(Stock.product_id == product_id)
    ).all()
    batches = db.scalars(
        select(ProductBatch)
        .where(ProductBatch.product_id == product_id, ProductBatch.quantity > 0)
        .order_by(ProductBatch.received_at)
    ).all()
    movements = db.scalars(
        select(StockMovement)
        .where(StockMovement.product_id == product_id)
        .order_by(StockMovement.created_at.desc())
        .limit(50)
    ).all()

    total_qty = sum((s.quantity or Decimal("0")) for s in stocks) or Decimal("0")
    reserved = sum((s.reserved or Decimal("0")) for s in stocks) or Decimal("0")
    data = product_dict(product, total_qty, reserved)
    data["stocks"] = [
        {
            "warehouse_id": s.warehouse_id,
            "warehouse": s.warehouse.name if s.warehouse else None,
            "quantity": s.quantity,
            "reserved": s.reserved,
            "available": (s.quantity or Decimal("0")) - (s.reserved or Decimal("0")),
        }
        for s in stocks
    ]
    data["batches"] = [
        {
            "id": b.id,
            "warehouse_id": b.warehouse_id,
            "batch_number": b.batch_number,
            "quantity": b.quantity,
            "unit_cost": b.unit_cost,
            "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
            "received_at": b.received_at.isoformat() if b.received_at else None,
        }
        for b in batches
    ]
    data["movements"] = [
        {
            "id": m.id,
            "warehouse_id": m.warehouse_id,
            "movement_type": m.movement_type,
            "quantity": m.quantity,
            "unit_cost": m.unit_cost,
            "balance_after": m.balance_after,
            "reference_type": m.reference_type,
            "reference_id": m.reference_id,
            "note": m.note,
            "username": m.username,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in movements
    ]
    return data


@router.post("/products")
def create_product(body: ProductIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if db.scalars(select(Product).where(Product.sku == body.sku)).first():
        raise HTTPException(status_code=409, detail="Товар с таким артикулом уже существует")
    product = Product(**body.model_dump())
    db.add(product)
    db.flush()
    audit(db, "product", product.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    db.refresh(product)
    return product_dict(product)


@router.patch("/products/{product_id}")
def update_product(product_id: int, body: ProductPatch, request: Request, db: Session = Depends(get_db)) -> dict:
    product = get_product_or_404(db, product_id)
    changes = body.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(product, key, value)
    audit(db, "product", product.id, "update", body.model_dump(mode="json", exclude_unset=True),
          current_username(request))
    db.commit()
    db.refresh(product)
    return product_dict(product)


@router.delete("/products/{product_id}")
def delete_product(product_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    product = get_product_or_404(db, product_id)
    total = db.scalar(
        select(func.coalesce(func.sum(Stock.quantity), 0)).where(Stock.product_id == product_id)
    ) or Decimal("0")
    if total > 0:
        raise HTTPException(status_code=400, detail="Нельзя удалить товар с остатком. Сначала спишите остатки.")
    product.is_active = False
    audit(db, "product", product.id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True, "deactivated": True}


@router.get("/products/{product_id}/movements")
def product_movements(
    product_id: int,
    days: int = Query(90, ge=1, le=365),
    db: Session = Depends(get_db),
) -> list[dict]:
    since = datetime.now(UTC) - timedelta(days=days)
    movements = db.scalars(
        select(StockMovement)
        .where(StockMovement.product_id == product_id, StockMovement.created_at >= since)
        .order_by(StockMovement.created_at.desc())
    ).all()
    return [
        {
            "id": m.id,
            "warehouse_id": m.warehouse_id,
            "movement_type": m.movement_type,
            "quantity": m.quantity,
            "unit_cost": m.unit_cost,
            "balance_after": m.balance_after,
            "reference_type": m.reference_type,
            "reference_id": m.reference_id,
            "note": m.note,
            "username": m.username,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in movements
    ]


# ── Categories ────────────────────────────────────────────────────────────────

@router.get("/categories")
def list_categories(db: Session = Depends(get_db)) -> list[dict]:
    categories = db.scalars(select(Category).order_by(Category.name)).all()
    counts = dict(
        db.execute(
            select(Product.category_id, func.count()).where(Product.category_id.isnot(None))
            .group_by(Product.category_id)
        ).all()
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "parent_id": c.parent_id,
            "description": c.description,
            "is_active": c.is_active,
            "products_count": counts.get(c.id, 0),
        }
        for c in categories
    ]


@router.post("/categories")
def create_category(body: CategoryIn, request: Request, db: Session = Depends(get_db)) -> dict:
    category = Category(**body.model_dump())
    db.add(category)
    db.flush()
    audit(db, "category", category.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": category.id, "name": category.name}


@router.patch("/categories/{category_id}")
def update_category(category_id: int, body: CategoryIn, request: Request, db: Session = Depends(get_db)) -> dict:
    category = db.get(Category, category_id)
    if not category:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    for key, value in body.model_dump().items():
        setattr(category, key, value)
    audit(db, "category", category.id, "update", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": category.id, "name": category.name}


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    category = db.get(Category, category_id)
    if not category:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    in_use = db.scalar(select(func.count()).where(Product.category_id == category_id)) or 0
    if in_use:
        raise HTTPException(status_code=400, detail=f"Категория используется в {in_use} товарах")
    db.delete(category)
    audit(db, "category", category_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}


# ── Brands ────────────────────────────────────────────────────────────────────

@router.get("/brands")
def list_brands(db: Session = Depends(get_db)) -> list[dict]:
    brands = db.scalars(select(Brand).order_by(Brand.name)).all()
    counts = dict(
        db.execute(
            select(Product.brand_id, func.count()).where(Product.brand_id.isnot(None)).group_by(Product.brand_id)
        ).all()
    )
    return [
        {
            "id": b.id,
            "name": b.name,
            "description": b.description,
            "is_active": b.is_active,
            "products_count": counts.get(b.id, 0),
        }
        for b in brands
    ]


@router.post("/brands")
def create_brand(body: BrandIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if db.scalars(select(Brand).where(Brand.name == body.name)).first():
        raise HTTPException(status_code=409, detail="Бренд уже существует")
    brand = Brand(**body.model_dump())
    db.add(brand)
    db.flush()
    audit(db, "brand", brand.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": brand.id, "name": brand.name}


@router.patch("/brands/{brand_id}")
def update_brand(brand_id: int, body: BrandIn, request: Request, db: Session = Depends(get_db)) -> dict:
    brand = db.get(Brand, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Бренд не найден")
    for key, value in body.model_dump().items():
        setattr(brand, key, value)
    audit(db, "brand", brand.id, "update", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": brand.id, "name": brand.name}


@router.delete("/brands/{brand_id}")
def delete_brand(brand_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    brand = db.get(Brand, brand_id)
    if not brand:
        raise HTTPException(status_code=404, detail="Бренд не найден")
    in_use = db.scalar(select(func.count()).where(Product.brand_id == brand_id)) or 0
    if in_use:
        raise HTTPException(status_code=400, detail=f"Бренд используется в {in_use} товарах")
    db.delete(brand)
    audit(db, "brand", brand_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}
