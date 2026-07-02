"""Публичная витрина: каталог и оформление заказа с сайта.

Без авторизации. Себестоимость и закупочные цены не отдаются,
цены заказа фиксируются на backend по retail_price.
По образцу client_api из DemiResultsProduction.
"""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.db.session import get_db
from app.models.inventory import (
    Brand,
    Category,
    Customer,
    Order,
    OrderItem,
    Product,
    Stock,
    Warehouse,
)
from app.services.stock_service import audit, next_number, notify

router = APIRouter(prefix="/shop", tags=["shop"])

ZERO = Decimal("0")


class ShopOrderItemIn(BaseModel):
    product_id: int
    quantity: Decimal = Field(gt=0)


class ShopCustomerIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    phone: str = Field(min_length=5, max_length=64)
    email: str | None = None
    address: str | None = None


class ShopOrderIn(BaseModel):
    customer: ShopCustomerIn
    items: list[ShopOrderItemIn] = Field(min_length=1)
    note: str | None = None


def _availability(db: Session, product_ids: list[int]) -> dict[int, Decimal]:
    if not product_ids:
        return {}
    rows = db.execute(
        select(Stock.product_id, func.coalesce(func.sum(Stock.quantity - Stock.reserved), 0))
        .where(Stock.product_id.in_(product_ids))
        .group_by(Stock.product_id)
    ).all()
    return {r[0]: Decimal(r[1]) for r in rows}


def _public_product(p: Product, available: Decimal) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "description": p.description,
        "category": p.category.name if p.category else None,
        "category_id": p.category_id,
        "brand": p.brand.name if p.brand else None,
        "brand_id": p.brand_id,
        "unit": p.unit,
        "price": p.retail_price,
        "image_url": p.image_url,
        "in_stock": available > ZERO,
        "available": available if available > ZERO else ZERO,
    }


@router.get("/catalog")
def catalog(
    search: str = "",
    category_id: int | None = None,
    brand_id: int | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(60, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand))
        .where(Product.is_active == True)  # noqa: E712
        .order_by(Product.name)
    )
    if search:
        like = f"%{search}%"
        query = query.where(or_(Product.name.ilike(like), Product.description.ilike(like)))
    if category_id:
        query = query.where(Product.category_id == category_id)
    if brand_id:
        query = query.where(Product.brand_id == brand_id)

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    products = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    availability = _availability(db, [p.id for p in products])

    categories = db.scalars(
        select(Category).where(Category.is_active == True).order_by(Category.name)  # noqa: E712
    ).all()
    brands = db.scalars(select(Brand).where(Brand.is_active == True).order_by(Brand.name)).all()  # noqa: E712

    return {
        "items": [_public_product(p, availability.get(p.id, ZERO)) for p in products],
        "total": total,
        "page": page,
        "per_page": per_page,
        "categories": [{"id": c.id, "name": c.name} for c in categories],
        "brands": [{"id": b.id, "name": b.name} for b in brands],
    }


@router.get("/products/{product_id}")
def product_detail(product_id: int, db: Session = Depends(get_db)) -> dict:
    product = db.scalars(
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.brand))
        .where(Product.id == product_id, Product.is_active == True)  # noqa: E712
    ).first()
    if not product:
        raise HTTPException(status_code=404, detail="Товар не найден")
    availability = _availability(db, [product.id])
    return _public_product(product, availability.get(product.id, ZERO))


@router.post("/orders")
def create_shop_order(body: ShopOrderIn, db: Session = Depends(get_db)) -> dict:
    """Заказ с сайта: клиент находится/создается по телефону, цены фиксирует backend."""
    warehouse = db.scalars(
        select(Warehouse).where(Warehouse.is_active == True).order_by(Warehouse.id)  # noqa: E712
    ).first()
    if not warehouse:
        raise HTTPException(status_code=503, detail="Магазин временно не принимает заказы")

    product_ids = [i.product_id for i in body.items]
    products = {
        p.id: p
        for p in db.scalars(
            select(Product).where(Product.id.in_(product_ids), Product.is_active == True)  # noqa: E712
        ).all()
    }
    availability = _availability(db, product_ids)
    for item in body.items:
        product = products.get(item.product_id)
        if not product:
            raise HTTPException(status_code=404, detail=f"Товар {item.product_id} не найден")
        if availability.get(item.product_id, ZERO) < item.quantity:
            raise HTTPException(status_code=400, detail=f"«{product.name}» нет в наличии в нужном количестве")

    phone = body.customer.phone.strip()
    customer = db.scalars(select(Customer).where(Customer.phone == phone)).first()
    if not customer:
        customer = Customer(
            name=body.customer.name.strip(),
            phone=phone,
            email=body.customer.email,
            address=body.customer.address,
        )
        db.add(customer)
        db.flush()
    else:
        if body.customer.address:
            customer.address = body.customer.address
        if body.customer.email:
            customer.email = body.customer.email

    total = ZERO
    order = Order(
        number=next_number(db, Order, "SO"),
        customer_id=customer.id,
        warehouse_id=warehouse.id,
        source="website",
        delivery_address=body.customer.address,
        note=body.note,
        created_by="website",
    )
    db.add(order)
    db.flush()
    for item in body.items:
        product = products[item.product_id]
        price = product.retail_price or ZERO
        db.add(OrderItem(order_id=order.id, product_id=product.id, quantity=item.quantity, unit_price=price))
        total += item.quantity * price
    order.total_amount = total

    audit(db, "order", order.id, "create", {"source": "website", "customer_id": customer.id}, "website")
    notify(
        db,
        "order",
        f"Новый заказ с сайта {order.number}",
        f"{customer.name}, {phone}. Сумма {total}.",
        entity_type="order",
        entity_id=order.id,
    )
    db.commit()
    return {
        "ok": True,
        "number": order.number,
        "total_amount": order.total_amount,
        "message": "Заказ принят. Менеджер свяжется с вами для подтверждения.",
    }
