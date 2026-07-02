"""Складские операции: единственная точка изменения остатков.

Все документы (закупки, продажи, списания, возвраты, перемещения,
инвентаризация) меняют остатки только через функции этого модуля,
чтобы каждая операция оставляла StockMovement и корректно вела
партии (FIFO) и средневзвешенную себестоимость.
"""
import logging
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.inventory import (
    AuditLog,
    Notification,
    Product,
    ProductBatch,
    Stock,
    StockMovement,
)

log = logging.getLogger(__name__)

ZERO = Decimal("0")


def get_or_create_stock(db: Session, product_id: int, warehouse_id: int) -> Stock:
    stock = db.scalars(
        select(Stock).where(Stock.product_id == product_id, Stock.warehouse_id == warehouse_id)
    ).first()
    if not stock:
        stock = Stock(product_id=product_id, warehouse_id=warehouse_id, quantity=ZERO, reserved=ZERO)
        db.add(stock)
        db.flush()
    return stock


def next_number(db: Session, model, prefix: str) -> str:
    count = db.scalar(select(func.count()).select_from(model)) or 0
    return f"{prefix}-{count + 1:05d}"


def audit(
    db: Session,
    entity_type: str,
    entity_id: int,
    action: str,
    changes: dict | None = None,
    username: str | None = None,
) -> None:
    db.add(AuditLog(entity_type=entity_type, entity_id=entity_id, action=action, changes=changes, username=username))


def notify(
    db: Session,
    kind: str,
    title: str,
    body: str | None = None,
    entity_type: str | None = None,
    entity_id: int | None = None,
) -> None:
    db.add(Notification(kind=kind, title=title, body=body, entity_type=entity_type, entity_id=entity_id))


def _movement(
    db: Session,
    *,
    product_id: int,
    warehouse_id: int,
    movement_type: str,
    quantity: Decimal,
    unit_cost: Decimal,
    balance_after: Decimal,
    batch_id: int | None = None,
    reference_type: str | None = None,
    reference_id: int | None = None,
    note: str | None = None,
    username: str | None = None,
) -> None:
    db.add(
        StockMovement(
            product_id=product_id,
            warehouse_id=warehouse_id,
            batch_id=batch_id,
            movement_type=movement_type,
            quantity=quantity,
            unit_cost=unit_cost,
            balance_after=balance_after,
            reference_type=reference_type,
            reference_id=reference_id,
            note=note,
            username=username,
        )
    )


def check_low_stock(db: Session, product: Product, warehouse_id: int) -> None:
    if product.min_stock is None or product.min_stock <= ZERO:
        return
    stock = get_or_create_stock(db, product.id, warehouse_id)
    available = (stock.quantity or ZERO) - (stock.reserved or ZERO)
    if available <= product.min_stock:
        exists = db.scalars(
            select(Notification).where(
                Notification.kind == "low_stock",
                Notification.entity_type == "product",
                Notification.entity_id == product.id,
                Notification.is_read == False,  # noqa: E712
            )
        ).first()
        if not exists:
            notify(
                db,
                "low_stock",
                f"Низкий остаток: {product.name}",
                f"Доступно {available} {product.unit}, минимум {product.min_stock} {product.unit}.",
                entity_type="product",
                entity_id=product.id,
            )


def receive_stock(
    db: Session,
    *,
    product: Product,
    warehouse_id: int,
    quantity: Decimal,
    unit_cost: Decimal,
    batch_number: str | None = None,
    expiry_date: date | None = None,
    reference_type: str | None = None,
    reference_id: int | None = None,
    note: str | None = None,
    username: str | None = None,
    update_cost: bool = True,
) -> ProductBatch:
    """Приход: новая партия, пересчет средневзвешенной себестоимости."""
    if quantity <= ZERO:
        raise HTTPException(status_code=400, detail="Количество прихода должно быть больше нуля")
    stock = get_or_create_stock(db, product.id, warehouse_id)

    if update_cost:
        total_qty = db.scalar(
            select(func.coalesce(func.sum(Stock.quantity), 0)).where(Stock.product_id == product.id)
        ) or ZERO
        old_value = Decimal(total_qty) * (product.cost_price or ZERO)
        new_value = old_value + quantity * unit_cost
        new_qty = Decimal(total_qty) + quantity
        product.cost_price = (new_value / new_qty).quantize(Decimal("0.01")) if new_qty > ZERO else unit_cost
        product.purchase_price = unit_cost

    batch = ProductBatch(
        product_id=product.id,
        warehouse_id=warehouse_id,
        batch_number=batch_number,
        quantity=quantity,
        unit_cost=unit_cost,
        expiry_date=expiry_date,
        reference_type=reference_type,
        reference_id=reference_id,
    )
    db.add(batch)
    stock.quantity = (stock.quantity or ZERO) + quantity
    db.flush()
    movement_types = {"return": "return_in", "adjustment": "adjustment"}
    _movement(
        db,
        product_id=product.id,
        warehouse_id=warehouse_id,
        movement_type=movement_types.get(reference_type or "", "receipt"),
        quantity=quantity,
        unit_cost=unit_cost,
        balance_after=stock.quantity,
        batch_id=batch.id,
        reference_type=reference_type,
        reference_id=reference_id,
        note=note,
        username=username,
    )
    return batch


def consume_stock(
    db: Session,
    *,
    product: Product,
    warehouse_id: int,
    quantity: Decimal,
    movement_type: str,
    reference_type: str | None = None,
    reference_id: int | None = None,
    note: str | None = None,
    username: str | None = None,
    from_reserve: bool = False,
) -> Decimal:
    """Расход по FIFO-партиям. Возвращает средневзвешенную себестоимость расхода."""
    if quantity <= ZERO:
        raise HTTPException(status_code=400, detail="Количество расхода должно быть больше нуля")
    stock = get_or_create_stock(db, product.id, warehouse_id)
    available = (stock.quantity or ZERO) - (ZERO if from_reserve else (stock.reserved or ZERO))
    if available < quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Недостаточно товара «{product.name}»: доступно {available}, требуется {quantity}",
        )

    remaining = quantity
    cost_value = ZERO
    batches = db.scalars(
        select(ProductBatch)
        .where(
            ProductBatch.product_id == product.id,
            ProductBatch.warehouse_id == warehouse_id,
            ProductBatch.quantity > ZERO,
        )
        .order_by(ProductBatch.received_at, ProductBatch.id)
    ).all()
    for batch in batches:
        if remaining <= ZERO:
            break
        take = min(batch.quantity, remaining)
        batch.quantity = batch.quantity - take
        cost_value += take * (batch.unit_cost or ZERO)
        remaining -= take
    if remaining > ZERO:  # партии не покрыли расход — добираем по учетной себестоимости
        cost_value += remaining * (product.cost_price or ZERO)

    stock.quantity = (stock.quantity or ZERO) - quantity
    if from_reserve:
        stock.reserved = max(ZERO, (stock.reserved or ZERO) - quantity)
    db.flush()
    unit_cost = (cost_value / quantity).quantize(Decimal("0.01")) if quantity > ZERO else ZERO
    _movement(
        db,
        product_id=product.id,
        warehouse_id=warehouse_id,
        movement_type=movement_type,
        quantity=-quantity,
        unit_cost=unit_cost,
        balance_after=stock.quantity,
        reference_type=reference_type,
        reference_id=reference_id,
        note=note,
        username=username,
    )
    check_low_stock(db, product, warehouse_id)
    return unit_cost


def reserve_stock(db: Session, *, product: Product, warehouse_id: int, quantity: Decimal) -> None:
    stock = get_or_create_stock(db, product.id, warehouse_id)
    available = (stock.quantity or ZERO) - (stock.reserved or ZERO)
    if available < quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Нельзя зарезервировать «{product.name}»: доступно {available}, требуется {quantity}",
        )
    stock.reserved = (stock.reserved or ZERO) + quantity


def release_reserve(db: Session, *, product_id: int, warehouse_id: int, quantity: Decimal) -> None:
    stock = get_or_create_stock(db, product_id, warehouse_id)
    stock.reserved = max(ZERO, (stock.reserved or ZERO) - quantity)


def transfer_stock(
    db: Session,
    *,
    product: Product,
    from_warehouse_id: int,
    to_warehouse_id: int,
    quantity: Decimal,
    note: str | None = None,
    username: str | None = None,
) -> None:
    """Перемещение между складами: расход FIFO + приход той же себестоимостью."""
    if from_warehouse_id == to_warehouse_id:
        raise HTTPException(status_code=400, detail="Склады перемещения совпадают")
    unit_cost = consume_stock(
        db,
        product=product,
        warehouse_id=from_warehouse_id,
        quantity=quantity,
        movement_type="transfer_out",
        reference_type="transfer",
        note=note,
        username=username,
    )
    receive_stock(
        db,
        product=product,
        warehouse_id=to_warehouse_id,
        quantity=quantity,
        unit_cost=unit_cost,
        reference_type="transfer",
        note=note,
        username=username,
        update_cost=False,
    )


def adjust_stock(
    db: Session,
    *,
    product: Product,
    warehouse_id: int,
    actual_quantity: Decimal,
    reference_type: str | None = None,
    reference_id: int | None = None,
    note: str | None = None,
    username: str | None = None,
) -> Decimal:
    """Корректировка до фактического остатка (инвентаризация). Возвращает разницу."""
    stock = get_or_create_stock(db, product.id, warehouse_id)
    diff = actual_quantity - (stock.quantity or ZERO)
    if diff == ZERO:
        return ZERO
    if diff > ZERO:
        receive_stock(
            db,
            product=product,
            warehouse_id=warehouse_id,
            quantity=diff,
            unit_cost=product.cost_price or ZERO,
            reference_type=reference_type or "adjustment",
            reference_id=reference_id,
            note=note or "Инвентаризация: излишек",
            username=username,
            update_cost=False,
        )
    else:
        consume_stock(
            db,
            product=product,
            warehouse_id=warehouse_id,
            quantity=-diff,
            movement_type="adjustment",
            reference_type=reference_type or "adjustment",
            reference_id=reference_id,
            note=note or "Инвентаризация: недостача",
            username=username,
        )
    return diff
