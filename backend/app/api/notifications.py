"""Уведомления: низкий остаток, сроки годности, заказы, системные."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from app.db.session import get_db
from app.models.inventory import Notification, Product, ProductBatch, Stock
from app.services.stock_service import notify

router = APIRouter(prefix="/admin/notifications", tags=["notifications"])


def notification_dict(n: Notification) -> dict:
    return {
        "id": n.id,
        "kind": n.kind,
        "title": n.title,
        "body": n.body,
        "entity_type": n.entity_type,
        "entity_id": n.entity_id,
        "is_read": n.is_read,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


@router.get("")
def list_notifications(
    unread_only: bool = False,
    kind: str | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = select(Notification).order_by(Notification.created_at.desc())
    if unread_only:
        query = query.where(Notification.is_read == False)  # noqa: E712
    if kind:
        query = query.where(Notification.kind == kind)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    unread = db.scalar(
        select(func.count()).select_from(Notification).where(Notification.is_read == False)  # noqa: E712
    ) or 0
    rows = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": [notification_dict(n) for n in rows],
        "total": total,
        "unread": unread,
        "page": page,
        "per_page": per_page,
    }


@router.post("/{notification_id}/read")
def mark_read(notification_id: int, db: Session = Depends(get_db)) -> dict:
    db.execute(update(Notification).where(Notification.id == notification_id).values(is_read=True))
    db.commit()
    return {"ok": True}


@router.post("/read-all")
def mark_all_read(db: Session = Depends(get_db)) -> dict:
    db.execute(update(Notification).where(Notification.is_read == False).values(is_read=True))  # noqa: E712
    db.commit()
    return {"ok": True}


@router.post("/scan")
def scan_alerts(db: Session = Depends(get_db)) -> dict:
    """Проверка складов: низкие остатки и товары с истекающим сроком годности."""
    created = 0

    # Низкие остатки: суммарный доступный остаток по товару ниже минимума
    rows = db.execute(
        select(
            Product,
            func.coalesce(func.sum(Stock.quantity), 0),
            func.coalesce(func.sum(Stock.reserved), 0),
        )
        .outerjoin(Stock, Stock.product_id == Product.id)
        .where(Product.is_active == True, Product.min_stock > 0)  # noqa: E712
        .group_by(Product.id)
    ).all()
    for product, qty, reserved in rows:
        available = qty - reserved
        if available > product.min_stock:
            continue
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
            created += 1

    # Истекающие сроки годности: 30 дней
    deadline = date.today() + timedelta(days=30)
    batches = db.scalars(
        select(ProductBatch)
        .options(selectinload(ProductBatch.product))
        .where(
            ProductBatch.quantity > 0,
            ProductBatch.expiry_date.isnot(None),
            ProductBatch.expiry_date <= deadline,
        )
    ).all()
    for batch in batches:
        exists = db.scalars(
            select(Notification).where(
                Notification.kind == "expiry",
                Notification.entity_type == "batch",
                Notification.entity_id == batch.id,
                Notification.is_read == False,  # noqa: E712
            )
        ).first()
        if not exists:
            days_left = (batch.expiry_date - date.today()).days
            name = batch.product.name if batch.product else f"товар {batch.product_id}"
            notify(
                db,
                "expiry",
                f"Истекает срок годности: {name}",
                f"Партия {batch.batch_number or batch.id}: {batch.quantity} ед., осталось {days_left} дн.",
                entity_type="batch",
                entity_id=batch.id,
            )
            created += 1

    db.commit()
    return {"ok": True, "created": created}
