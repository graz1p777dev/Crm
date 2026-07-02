"""Закупки: заказы поставщикам, приемка на склад."""
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import Product, PurchaseOrder, PurchaseOrderItem, Supplier, Warehouse
from app.services.stock_service import audit, next_number, notify, receive_stock

router = APIRouter(prefix="/admin/purchases", tags=["purchases"])


class PurchaseItemIn(BaseModel):
    product_id: int
    quantity: Decimal
    unit_price: Decimal
    batch_number: str | None = None
    expiry_date: date | None = None


class PurchaseIn(BaseModel):
    supplier_id: int
    warehouse_id: int
    expected_at: date | None = None
    note: str | None = None
    items: list[PurchaseItemIn]


class ReceiveItemIn(BaseModel):
    item_id: int
    received_quantity: Decimal
    batch_number: str | None = None
    expiry_date: date | None = None


class ReceiveIn(BaseModel):
    items: list[ReceiveItemIn] | None = None  # None = принять все полностью


def purchase_dict(p: PurchaseOrder, with_items: bool = False) -> dict:
    data = {
        "id": p.id,
        "number": p.number,
        "supplier_id": p.supplier_id,
        "supplier": p.supplier.name if p.supplier else None,
        "warehouse_id": p.warehouse_id,
        "warehouse": p.warehouse.name if p.warehouse else None,
        "status": p.status,
        "expected_at": p.expected_at.isoformat() if p.expected_at else None,
        "received_at": p.received_at.isoformat() if p.received_at else None,
        "total_amount": p.total_amount,
        "note": p.note,
        "created_by": p.created_by,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "items_count": len(p.items) if with_items else None,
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
                "received_quantity": i.received_quantity,
                "batch_number": i.batch_number,
                "expiry_date": i.expiry_date.isoformat() if i.expiry_date else None,
                "total": i.quantity * i.unit_price,
            }
            for i in p.items
        ]
    return data


def _load_purchase(db: Session, purchase_id: int) -> PurchaseOrder:
    purchase = db.scalars(
        select(PurchaseOrder)
        .options(
            selectinload(PurchaseOrder.items).selectinload(PurchaseOrderItem.product),
            selectinload(PurchaseOrder.supplier),
            selectinload(PurchaseOrder.warehouse),
        )
        .where(PurchaseOrder.id == purchase_id)
    ).first()
    if not purchase:
        raise HTTPException(status_code=404, detail="Закупка не найдена")
    return purchase


@router.get("")
def list_purchases(
    status: str | None = None,
    supplier_id: int | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(PurchaseOrder)
        .options(selectinload(PurchaseOrder.supplier), selectinload(PurchaseOrder.warehouse))
        .order_by(PurchaseOrder.created_at.desc())
    )
    if status:
        query = query.where(PurchaseOrder.status == status)
    if supplier_id:
        query = query.where(PurchaseOrder.supplier_id == supplier_id)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    purchases = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": [purchase_dict(p) for p in purchases],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.get("/{purchase_id}")
def get_purchase(purchase_id: int, db: Session = Depends(get_db)) -> dict:
    return purchase_dict(_load_purchase(db, purchase_id), with_items=True)


@router.post("")
def create_purchase(body: PurchaseIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if not body.items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")
    if not db.get(Supplier, body.supplier_id):
        raise HTTPException(status_code=404, detail="Поставщик не найден")
    if not db.get(Warehouse, body.warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    for item in body.items:
        if not db.get(Product, item.product_id):
            raise HTTPException(status_code=404, detail=f"Товар {item.product_id} не найден")

    username = current_username(request)
    total = sum(i.quantity * i.unit_price for i in body.items)
    purchase = PurchaseOrder(
        number=next_number(db, PurchaseOrder, "PO"),
        supplier_id=body.supplier_id,
        warehouse_id=body.warehouse_id,
        expected_at=body.expected_at,
        note=body.note,
        total_amount=total,
        created_by=username,
    )
    db.add(purchase)
    db.flush()
    for item in body.items:
        db.add(
            PurchaseOrderItem(
                purchase_order_id=purchase.id,
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price=item.unit_price,
                batch_number=item.batch_number,
                expiry_date=item.expiry_date,
            )
        )
    audit(db, "purchase", purchase.id, "create", body.model_dump(mode="json"), username)
    db.commit()
    return purchase_dict(_load_purchase(db, purchase.id), with_items=True)


@router.post("/{purchase_id}/order")
def mark_ordered(purchase_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    purchase = _load_purchase(db, purchase_id)
    if purchase.status != "draft":
        raise HTTPException(status_code=400, detail="Закупка уже отправлена или закрыта")
    purchase.status = "ordered"
    audit(db, "purchase", purchase.id, "status", {"status": "ordered"}, current_username(request))
    db.commit()
    return purchase_dict(purchase, with_items=True)


@router.post("/{purchase_id}/receive")
def receive_purchase(purchase_id: int, body: ReceiveIn, request: Request, db: Session = Depends(get_db)) -> dict:
    """Приемка: создает партии, обновляет остатки и себестоимость."""
    purchase = _load_purchase(db, purchase_id)
    if purchase.status not in ("draft", "ordered"):
        raise HTTPException(status_code=400, detail="Закупка уже принята или отменена")

    username = current_username(request)
    overrides = {r.item_id: r for r in (body.items or [])}
    for item in purchase.items:
        override = overrides.get(item.id)
        qty = override.received_quantity if override else item.quantity
        if qty <= 0:
            continue
        batch_number = (override.batch_number if override else None) or item.batch_number or purchase.number
        expiry = (override.expiry_date if override else None) or item.expiry_date
        receive_stock(
            db,
            product=item.product,
            warehouse_id=purchase.warehouse_id,
            quantity=qty,
            unit_cost=item.unit_price,
            batch_number=batch_number,
            expiry_date=expiry,
            reference_type="purchase",
            reference_id=purchase.id,
            note=f"Приемка {purchase.number}",
            username=username,
        )
        item.received_quantity = qty

    purchase.status = "received"
    purchase.received_at = datetime.now(UTC)
    audit(db, "purchase", purchase.id, "status", {"status": "received"}, username)
    notify(
        db,
        "system",
        f"Закупка {purchase.number} принята",
        f"Товары оприходованы на склад «{purchase.warehouse.name if purchase.warehouse else purchase.warehouse_id}».",
        entity_type="purchase",
        entity_id=purchase.id,
    )
    db.commit()
    return purchase_dict(_load_purchase(db, purchase.id), with_items=True)


@router.post("/{purchase_id}/cancel")
def cancel_purchase(purchase_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    purchase = _load_purchase(db, purchase_id)
    if purchase.status == "received":
        raise HTTPException(status_code=400, detail="Принятую закупку нельзя отменить. Оформите возврат поставщику.")
    purchase.status = "cancelled"
    audit(db, "purchase", purchase.id, "status", {"status": "cancelled"}, current_username(request))
    db.commit()
    return purchase_dict(purchase, with_items=True)


@router.delete("/{purchase_id}")
def delete_purchase(purchase_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    purchase = _load_purchase(db, purchase_id)
    if purchase.status not in ("draft", "cancelled"):
        raise HTTPException(status_code=400, detail="Удалять можно только черновики и отмененные закупки")
    db.delete(purchase)
    audit(db, "purchase", purchase_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}
