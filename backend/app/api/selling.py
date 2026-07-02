"""Продажи и заказы: жизненный цикл заказа, POS-продажи, возвраты."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import (
    Customer,
    Order,
    OrderItem,
    Product,
    ReturnDoc,
    ReturnItem,
    Sale,
    SaleItem,
    Warehouse,
)
from app.services.stock_service import (
    audit,
    consume_stock,
    next_number,
    notify,
    receive_stock,
    release_reserve,
    reserve_stock,
)

router = APIRouter(prefix="/admin", tags=["selling"])

ZERO = Decimal("0")

ORDER_TRANSITIONS = {
    "new": {"confirmed", "cancelled"},
    "confirmed": {"paid", "shipped", "cancelled"},
    "paid": {"shipped", "cancelled"},
    "shipped": {"completed"},
    "completed": set(),
    "cancelled": set(),
}


class OrderItemIn(BaseModel):
    product_id: int
    quantity: Decimal
    unit_price: Decimal | None = None  # None = розничная цена товара


class OrderIn(BaseModel):
    customer_id: int | None = None
    warehouse_id: int
    lead_id: int | None = None
    source: str = "manual"
    delivery_address: str | None = None
    discount_amount: Decimal = ZERO
    note: str | None = None
    items: list[OrderItemIn]


class SaleIn(BaseModel):
    customer_id: int | None = None
    warehouse_id: int
    payment_method: str = "cash"
    discount_amount: Decimal = ZERO
    note: str | None = None
    items: list[OrderItemIn]


class ReturnItemIn(BaseModel):
    product_id: int
    quantity: Decimal
    unit_price: Decimal = ZERO


class ReturnIn(BaseModel):
    direction: str  # from_customer | to_supplier
    warehouse_id: int
    sale_id: int | None = None
    customer_id: int | None = None
    supplier_id: int | None = None
    reason: str | None = None
    items: list[ReturnItemIn]


def order_dict(o: Order, with_items: bool = False) -> dict:
    data = {
        "id": o.id,
        "number": o.number,
        "customer_id": o.customer_id,
        "customer": o.customer.name if o.customer else None,
        "warehouse_id": o.warehouse_id,
        "warehouse": o.warehouse.name if o.warehouse else None,
        "lead_id": o.lead_id,
        "status": o.status,
        "payment_status": o.payment_status,
        "source": o.source,
        "delivery_address": o.delivery_address,
        "discount_amount": o.discount_amount,
        "total_amount": o.total_amount,
        "note": o.note,
        "created_by": o.created_by,
        "created_at": o.created_at.isoformat() if o.created_at else None,
    }
    if with_items:
        data["items"] = [
            {
                "id": i.id,
                "product_id": i.product_id,
                "product": i.product.name if i.product else None,
                "sku": i.product.sku if i.product else None,
                "unit": i.product.unit if i.product else None,
                "quantity": i.quantity,
                "unit_price": i.unit_price,
                "total": i.quantity * i.unit_price,
            }
            for i in o.items
        ]
    return data


def sale_dict(s: Sale, with_items: bool = False) -> dict:
    data = {
        "id": s.id,
        "number": s.number,
        "order_id": s.order_id,
        "customer_id": s.customer_id,
        "customer": s.customer.name if s.customer else None,
        "warehouse_id": s.warehouse_id,
        "warehouse": s.warehouse.name if s.warehouse else None,
        "payment_method": s.payment_method,
        "total_amount": s.total_amount,
        "total_cost": s.total_cost,
        "profit": s.profit,
        "status": s.status,
        "note": s.note,
        "created_by": s.created_by,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }
    if with_items:
        data["items"] = [
            {
                "id": i.id,
                "product_id": i.product_id,
                "product": i.product.name if i.product else None,
                "quantity": i.quantity,
                "unit_price": i.unit_price,
                "unit_cost": i.unit_cost,
                "total": i.quantity * i.unit_price,
            }
            for i in s.items
        ]
    return data


def _load_order(db: Session, order_id: int) -> Order:
    order = db.scalars(
        select(Order)
        .options(
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.customer),
            selectinload(Order.warehouse),
        )
        .where(Order.id == order_id)
    ).first()
    if not order:
        raise HTTPException(status_code=404, detail="Заказ не найден")
    return order


def _resolve_items(db: Session, items: list[OrderItemIn]) -> list[tuple[Product, Decimal, Decimal]]:
    if not items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")
    resolved = []
    for item in items:
        product = db.get(Product, item.product_id)
        if not product:
            raise HTTPException(status_code=404, detail=f"Товар {item.product_id} не найден")
        price = item.unit_price if item.unit_price is not None else (product.retail_price or ZERO)
        resolved.append((product, item.quantity, price))
    return resolved


def _create_sale_from_order(db: Session, order: Order, username: str | None) -> Sale:
    """Отгрузка заказа: списание из резерва по FIFO, фиксация себестоимости и прибыли."""
    sale = Sale(
        number=next_number(db, Sale, "SA"),
        order_id=order.id,
        customer_id=order.customer_id,
        warehouse_id=order.warehouse_id,
        payment_method="transfer" if order.payment_status == "paid" else "cash",
        note=f"По заказу {order.number}",
        created_by=username,
    )
    db.add(sale)
    db.flush()
    total = ZERO
    total_cost = ZERO
    for item in order.items:
        unit_cost = consume_stock(
            db,
            product=item.product,
            warehouse_id=order.warehouse_id,
            quantity=item.quantity,
            movement_type="sale",
            reference_type="sale",
            reference_id=sale.id,
            note=f"Продажа {sale.number}",
            username=username,
            from_reserve=True,
        )
        db.add(
            SaleItem(
                sale_id=sale.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                unit_cost=unit_cost,
            )
        )
        total += item.quantity * item.unit_price
        total_cost += item.quantity * unit_cost
    total -= order.discount_amount or ZERO
    sale.total_amount = total
    sale.total_cost = total_cost
    sale.profit = total - total_cost
    return sale


# ── Orders ────────────────────────────────────────────────────────────────────

@router.get("/orders")
def list_orders(
    status: str | None = None,
    customer_id: int | None = None,
    search: str = "",
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(Order)
        .options(selectinload(Order.customer), selectinload(Order.warehouse))
        .order_by(Order.created_at.desc())
    )
    if status:
        query = query.where(Order.status == status)
    if customer_id:
        query = query.where(Order.customer_id == customer_id)
    if search:
        query = query.where(Order.number.ilike(f"%{search}%"))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    orders = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    counts = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    return {
        "items": [order_dict(o) for o in orders],
        "total": total,
        "page": page,
        "per_page": per_page,
        "status_counts": counts,
    }


@router.get("/orders/{order_id}")
def get_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    return order_dict(_load_order(db, order_id), with_items=True)


@router.post("/orders")
def create_order(body: OrderIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if not db.get(Warehouse, body.warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    if body.customer_id and not db.get(Customer, body.customer_id):
        raise HTTPException(status_code=404, detail="Клиент не найден")
    resolved = _resolve_items(db, body.items)
    username = current_username(request)
    total = sum(qty * price for _, qty, price in resolved) - (body.discount_amount or ZERO)
    order = Order(
        number=next_number(db, Order, "SO"),
        customer_id=body.customer_id,
        warehouse_id=body.warehouse_id,
        lead_id=body.lead_id,
        source=body.source,
        delivery_address=body.delivery_address,
        discount_amount=body.discount_amount,
        total_amount=total,
        note=body.note,
        created_by=username,
    )
    db.add(order)
    db.flush()
    for product, qty, price in resolved:
        db.add(OrderItem(order_id=order.id, product_id=product.id, quantity=qty, unit_price=price))
    audit(db, "order", order.id, "create", body.model_dump(mode="json"), username)
    notify(db, "order", f"Новый заказ {order.number}", f"Сумма {total}.", entity_type="order", entity_id=order.id)
    db.commit()
    return order_dict(_load_order(db, order.id), with_items=True)


@router.post("/orders/{order_id}/status")
def change_order_status(
    order_id: int,
    status: str = Query(...),
    request: Request = None,
    db: Session = Depends(get_db),
) -> dict:
    order = _load_order(db, order_id)
    allowed = ORDER_TRANSITIONS.get(order.status, set())
    if status not in allowed:
        raise HTTPException(status_code=400, detail=f"Нельзя перевести заказ из «{order.status}» в «{status}»")
    username = current_username(request) if request else None

    if status == "confirmed":  # резервируем товар
        for item in order.items:
            reserve_stock(db, product=item.product, warehouse_id=order.warehouse_id, quantity=item.quantity)
    elif status == "paid":
        order.payment_status = "paid"
    elif status == "shipped":
        _create_sale_from_order(db, order, username)
    elif status == "cancelled" and order.status in ("confirmed", "paid"):  # снимаем резерв
        for item in order.items:
            release_reserve(db, product_id=item.product_id, warehouse_id=order.warehouse_id, quantity=item.quantity)

    order.status = status
    audit(db, "order", order.id, "status", {"status": status}, username)
    db.commit()
    return order_dict(_load_order(db, order.id), with_items=True)


@router.delete("/orders/{order_id}")
def delete_order(order_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    order = _load_order(db, order_id)
    if order.status not in ("new", "cancelled"):
        raise HTTPException(status_code=400, detail="Удалять можно только новые и отмененные заказы")
    db.delete(order)
    audit(db, "order", order_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}


# ── Sales ─────────────────────────────────────────────────────────────────────

@router.get("/sales")
def list_sales(
    customer_id: int | None = None,
    warehouse_id: int | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(Sale)
        .options(selectinload(Sale.customer), selectinload(Sale.warehouse))
        .order_by(Sale.created_at.desc())
    )
    if customer_id:
        query = query.where(Sale.customer_id == customer_id)
    if warehouse_id:
        query = query.where(Sale.warehouse_id == warehouse_id)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    sales = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {"items": [sale_dict(s) for s in sales], "total": total, "page": page, "per_page": per_page}


@router.get("/sales/{sale_id}")
def get_sale(sale_id: int, db: Session = Depends(get_db)) -> dict:
    sale = db.scalars(
        select(Sale)
        .options(
            selectinload(Sale.items).selectinload(SaleItem.product),
            selectinload(Sale.customer),
            selectinload(Sale.warehouse),
        )
        .where(Sale.id == sale_id)
    ).first()
    if not sale:
        raise HTTPException(status_code=404, detail="Продажа не найдена")
    return sale_dict(sale, with_items=True)


@router.post("/sales")
def create_sale(body: SaleIn, request: Request, db: Session = Depends(get_db)) -> dict:
    """Прямая продажа (POS): сразу списывает товар со склада."""
    if not db.get(Warehouse, body.warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    resolved = _resolve_items(db, body.items)
    username = current_username(request)
    sale = Sale(
        number=next_number(db, Sale, "SA"),
        customer_id=body.customer_id,
        warehouse_id=body.warehouse_id,
        payment_method=body.payment_method,
        note=body.note,
        created_by=username,
    )
    db.add(sale)
    db.flush()
    total = ZERO
    total_cost = ZERO
    for product, qty, price in resolved:
        unit_cost = consume_stock(
            db,
            product=product,
            warehouse_id=body.warehouse_id,
            quantity=qty,
            movement_type="sale",
            reference_type="sale",
            reference_id=sale.id,
            note=f"Продажа {sale.number}",
            username=username,
        )
        db.add(SaleItem(sale_id=sale.id, product_id=product.id, quantity=qty, unit_price=price, unit_cost=unit_cost))
        total += qty * price
        total_cost += qty * unit_cost
    total -= body.discount_amount or ZERO
    sale.total_amount = total
    sale.total_cost = total_cost
    sale.profit = total - total_cost
    audit(db, "sale", sale.id, "create", body.model_dump(mode="json"), username)
    db.commit()
    return get_sale(sale.id, db)


# ── Returns ───────────────────────────────────────────────────────────────────

@router.get("/returns")
def list_returns(
    direction: str | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = select(ReturnDoc).options(selectinload(ReturnDoc.warehouse)).order_by(ReturnDoc.created_at.desc())
    if direction:
        query = query.where(ReturnDoc.direction == direction)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    docs = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": [
            {
                "id": d.id,
                "number": d.number,
                "direction": d.direction,
                "warehouse": d.warehouse.name if d.warehouse else None,
                "sale_id": d.sale_id,
                "status": d.status,
                "reason": d.reason,
                "total_amount": d.total_amount,
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.post("/returns")
def create_return(body: ReturnIn, request: Request, db: Session = Depends(get_db)) -> dict:
    """Возврат от клиента — товар возвращается на склад; поставщику — списывается."""
    if body.direction not in ("from_customer", "to_supplier"):
        raise HTTPException(status_code=400, detail="direction: from_customer или to_supplier")
    if not db.get(Warehouse, body.warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    if not body.items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")

    username = current_username(request)
    doc = ReturnDoc(
        number=next_number(db, ReturnDoc, "RT"),
        direction=body.direction,
        warehouse_id=body.warehouse_id,
        sale_id=body.sale_id,
        customer_id=body.customer_id,
        supplier_id=body.supplier_id,
        reason=body.reason,
        status="completed",
        created_by=username,
    )
    db.add(doc)
    db.flush()
    total = ZERO
    for item in body.items:
        product = db.get(Product, item.product_id)
        if not product:
            raise HTTPException(status_code=404, detail=f"Товар {item.product_id} не найден")
        db.add(
            ReturnItem(
                return_id=doc.id, product_id=item.product_id, quantity=item.quantity, unit_price=item.unit_price
            )
        )
        if body.direction == "from_customer":
            receive_stock(
                db,
                product=product,
                warehouse_id=body.warehouse_id,
                quantity=item.quantity,
                unit_cost=product.cost_price or ZERO,
                reference_type="return",
                reference_id=doc.id,
                note=f"Возврат {doc.number}",
                username=username,
                update_cost=False,
            )
        else:
            consume_stock(
                db,
                product=product,
                warehouse_id=body.warehouse_id,
                quantity=item.quantity,
                movement_type="return_out",
                reference_type="return",
                reference_id=doc.id,
                note=f"Возврат поставщику {doc.number}",
                username=username,
            )
        total += item.quantity * item.unit_price

    doc.total_amount = total
    if body.direction == "from_customer" and body.sale_id:
        sale = db.get(Sale, body.sale_id)
        if sale:
            sale.status = "refunded"
    audit(db, "return", doc.id, "create", body.model_dump(mode="json"), username)
    db.commit()
    return {"id": doc.id, "number": doc.number, "total_amount": doc.total_amount}
