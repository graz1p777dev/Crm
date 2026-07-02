"""Склады, остатки, партии, движение товара, перемещения."""
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import (
    Product,
    ProductBatch,
    Stock,
    StockMovement,
    Warehouse,
)
from app.services.stock_service import audit, transfer_stock

router = APIRouter(prefix="/admin", tags=["warehouse"])


class WarehouseIn(BaseModel):
    name: str
    kind: str = "warehouse"
    address: str | None = None
    is_active: bool = True


class TransferIn(BaseModel):
    product_id: int
    from_warehouse_id: int
    to_warehouse_id: int
    quantity: Decimal
    note: str | None = None


# ── Warehouses ────────────────────────────────────────────────────────────────

@router.get("/warehouses")
def list_warehouses(db: Session = Depends(get_db)) -> list[dict]:
    warehouses = db.scalars(select(Warehouse).order_by(Warehouse.name)).all()
    values = dict(
        db.execute(
            select(
                Stock.warehouse_id,
                func.coalesce(func.sum(Stock.quantity * Product.cost_price), 0),
            )
            .join(Product, Product.id == Stock.product_id)
            .group_by(Stock.warehouse_id)
        ).all()
    )
    counts = dict(
        db.execute(
            select(Stock.warehouse_id, func.count()).where(Stock.quantity > 0).group_by(Stock.warehouse_id)
        ).all()
    )
    return [
        {
            "id": w.id,
            "name": w.name,
            "kind": w.kind,
            "address": w.address,
            "is_active": w.is_active,
            "stock_value": values.get(w.id, Decimal("0")),
            "products_count": counts.get(w.id, 0),
        }
        for w in warehouses
    ]


@router.post("/warehouses")
def create_warehouse(body: WarehouseIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if db.scalars(select(Warehouse).where(Warehouse.name == body.name)).first():
        raise HTTPException(status_code=409, detail="Склад с таким названием уже существует")
    warehouse = Warehouse(**body.model_dump())
    db.add(warehouse)
    db.flush()
    audit(db, "warehouse", warehouse.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": warehouse.id, "name": warehouse.name}


@router.patch("/warehouses/{warehouse_id}")
def update_warehouse(warehouse_id: int, body: WarehouseIn, request: Request, db: Session = Depends(get_db)) -> dict:
    warehouse = db.get(Warehouse, warehouse_id)
    if not warehouse:
        raise HTTPException(status_code=404, detail="Склад не найден")
    for key, value in body.model_dump().items():
        setattr(warehouse, key, value)
    audit(db, "warehouse", warehouse.id, "update", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return {"id": warehouse.id, "name": warehouse.name}


@router.delete("/warehouses/{warehouse_id}")
def delete_warehouse(warehouse_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    warehouse = db.get(Warehouse, warehouse_id)
    if not warehouse:
        raise HTTPException(status_code=404, detail="Склад не найден")
    qty = db.scalar(
        select(func.coalesce(func.sum(Stock.quantity), 0)).where(Stock.warehouse_id == warehouse_id)
    ) or Decimal("0")
    if qty > 0:
        raise HTTPException(status_code=400, detail="На складе есть остатки. Сначала переместите или спишите их.")
    warehouse.is_active = False
    audit(db, "warehouse", warehouse_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True, "deactivated": True}


# ── Stock ─────────────────────────────────────────────────────────────────────

@router.get("/stock")
def list_stock(
    warehouse_id: int | None = None,
    search: str = "",
    low_stock: bool = False,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(Stock)
        .join(Product, Product.id == Stock.product_id)
        .options(selectinload(Stock.product), selectinload(Stock.warehouse))
        .where(Stock.quantity != 0)
        .order_by(Product.name)
    )
    if warehouse_id:
        query = query.where(Stock.warehouse_id == warehouse_id)
    if search:
        like = f"%{search}%"
        query = query.where(Product.name.ilike(like) | Product.sku.ilike(like))
    if low_stock:
        query = query.where(Product.min_stock > 0, (Stock.quantity - Stock.reserved) <= Product.min_stock)

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    items = [
        {
            "id": s.id,
            "product_id": s.product_id,
            "product": s.product.name if s.product else None,
            "sku": s.product.sku if s.product else None,
            "unit": s.product.unit if s.product else None,
            "warehouse_id": s.warehouse_id,
            "warehouse": s.warehouse.name if s.warehouse else None,
            "quantity": s.quantity,
            "reserved": s.reserved,
            "available": (s.quantity or Decimal("0")) - (s.reserved or Decimal("0")),
            "min_stock": s.product.min_stock if s.product else Decimal("0"),
            "cost_price": s.product.cost_price if s.product else Decimal("0"),
            "value": (s.quantity or Decimal("0")) * (s.product.cost_price or Decimal("0")) if s.product else Decimal("0"),
        }
        for s in rows
    ]
    return {"items": items, "total": total, "page": page, "per_page": per_page}


@router.get("/stock/movements")
def list_movements(
    warehouse_id: int | None = None,
    product_id: int | None = None,
    movement_type: str | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(StockMovement)
        .options(selectinload(StockMovement.product), selectinload(StockMovement.warehouse))
        .order_by(StockMovement.created_at.desc())
    )
    if warehouse_id:
        query = query.where(StockMovement.warehouse_id == warehouse_id)
    if product_id:
        query = query.where(StockMovement.product_id == product_id)
    if movement_type:
        query = query.where(StockMovement.movement_type == movement_type)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    items = [
        {
            "id": m.id,
            "product_id": m.product_id,
            "product": m.product.name if m.product else None,
            "warehouse": m.warehouse.name if m.warehouse else None,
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
        for m in rows
    ]
    return {"items": items, "total": total, "page": page, "per_page": per_page}


@router.post("/stock/transfer")
def transfer(body: TransferIn, request: Request, db: Session = Depends(get_db)) -> dict:
    product = db.get(Product, body.product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Товар не найден")
    for wid in (body.from_warehouse_id, body.to_warehouse_id):
        if not db.get(Warehouse, wid):
            raise HTTPException(status_code=404, detail="Склад не найден")
    username = current_username(request)
    transfer_stock(
        db,
        product=product,
        from_warehouse_id=body.from_warehouse_id,
        to_warehouse_id=body.to_warehouse_id,
        quantity=body.quantity,
        note=body.note,
        username=username,
    )
    audit(db, "stock", product.id, "transfer", body.model_dump(mode="json"), username)
    db.commit()
    return {"ok": True}


@router.get("/stock/expiring")
def expiring_batches(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)) -> list[dict]:
    deadline = date.today() + timedelta(days=days)
    batches = db.scalars(
        select(ProductBatch)
        .options(selectinload(ProductBatch.product))
        .where(
            ProductBatch.quantity > 0,
            ProductBatch.expiry_date.isnot(None),
            ProductBatch.expiry_date <= deadline,
        )
        .order_by(ProductBatch.expiry_date)
    ).all()
    return [
        {
            "id": b.id,
            "product_id": b.product_id,
            "product": b.product.name if b.product else None,
            "warehouse_id": b.warehouse_id,
            "batch_number": b.batch_number,
            "quantity": b.quantity,
            "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
            "days_left": (b.expiry_date - date.today()).days if b.expiry_date else None,
        }
        for b in batches
    ]
