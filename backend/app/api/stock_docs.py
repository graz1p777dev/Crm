"""Списания и инвентаризация."""
from datetime import UTC, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import (
    AuditLog,
    InventoryCount,
    InventoryCountItem,
    Product,
    Stock,
    Warehouse,
    WriteOff,
    WriteOffItem,
)
from app.services.stock_service import adjust_stock, audit, consume_stock, next_number

router = APIRouter(prefix="/admin", tags=["stock-docs"])

ZERO = Decimal("0")


class WriteOffItemIn(BaseModel):
    product_id: int
    quantity: Decimal


class WriteOffIn(BaseModel):
    warehouse_id: int
    reason: str = "other"  # damage | expiry | loss | other
    note: str | None = None
    items: list[WriteOffItemIn]


class CountItemIn(BaseModel):
    item_id: int
    actual_quantity: Decimal


class CountUpdateIn(BaseModel):
    items: list[CountItemIn]


# ── Write-offs ────────────────────────────────────────────────────────────────

@router.get("/writeoffs")
def list_writeoffs(
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = (
        select(WriteOff)
        .options(selectinload(WriteOff.warehouse), selectinload(WriteOff.items).selectinload(WriteOffItem.product))
        .order_by(WriteOff.created_at.desc())
    )
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    docs = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": [
            {
                "id": d.id,
                "number": d.number,
                "warehouse": d.warehouse.name if d.warehouse else None,
                "reason": d.reason,
                "status": d.status,
                "total_cost": d.total_cost,
                "note": d.note,
                "created_by": d.created_by,
                "created_at": d.created_at.isoformat() if d.created_at else None,
                "items": [
                    {
                        "product_id": i.product_id,
                        "product": i.product.name if i.product else None,
                        "quantity": i.quantity,
                        "unit_cost": i.unit_cost,
                    }
                    for i in d.items
                ],
            }
            for d in docs
        ],
        "total": total,
        "page": page,
        "per_page": per_page,
    }


@router.post("/writeoffs")
def create_writeoff(body: WriteOffIn, request: Request, db: Session = Depends(get_db)) -> dict:
    """Списание проводится сразу: расход по FIFO с фиксацией себестоимости."""
    if not db.get(Warehouse, body.warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    if not body.items:
        raise HTTPException(status_code=400, detail="Добавьте хотя бы один товар")

    username = current_username(request)
    doc = WriteOff(
        number=next_number(db, WriteOff, "WO"),
        warehouse_id=body.warehouse_id,
        reason=body.reason,
        status="completed",
        note=body.note,
        created_by=username,
    )
    db.add(doc)
    db.flush()
    total_cost = ZERO
    for item in body.items:
        product = db.get(Product, item.product_id)
        if not product:
            raise HTTPException(status_code=404, detail=f"Товар {item.product_id} не найден")
        unit_cost = consume_stock(
            db,
            product=product,
            warehouse_id=body.warehouse_id,
            quantity=item.quantity,
            movement_type="writeoff",
            reference_type="writeoff",
            reference_id=doc.id,
            note=f"Списание {doc.number}: {body.reason}",
            username=username,
        )
        db.add(
            WriteOffItem(write_off_id=doc.id, product_id=item.product_id, quantity=item.quantity, unit_cost=unit_cost)
        )
        total_cost += item.quantity * unit_cost
    doc.total_cost = total_cost
    audit(db, "writeoff", doc.id, "create", body.model_dump(mode="json"), username)
    db.commit()
    return {"id": doc.id, "number": doc.number, "total_cost": doc.total_cost}


# ── Inventory counts ──────────────────────────────────────────────────────────

def count_dict(c: InventoryCount, with_items: bool = False) -> dict:
    data = {
        "id": c.id,
        "number": c.number,
        "warehouse_id": c.warehouse_id,
        "warehouse": c.warehouse.name if c.warehouse else None,
        "status": c.status,
        "note": c.note,
        "created_by": c.created_by,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "completed_at": c.completed_at.isoformat() if c.completed_at else None,
    }
    if with_items:
        data["items"] = [
            {
                "id": i.id,
                "product_id": i.product_id,
                "product": i.product.name if i.product else None,
                "sku": i.product.sku if i.product else None,
                "expected_quantity": i.expected_quantity,
                "actual_quantity": i.actual_quantity,
                "difference": (i.actual_quantity - i.expected_quantity) if i.actual_quantity is not None else None,
                "unit_cost": i.unit_cost,
            }
            for i in c.items
        ]
    return data


def _load_count(db: Session, count_id: int) -> InventoryCount:
    count = db.scalars(
        select(InventoryCount)
        .options(
            selectinload(InventoryCount.items).selectinload(InventoryCountItem.product),
            selectinload(InventoryCount.warehouse),
        )
        .where(InventoryCount.id == count_id)
    ).first()
    if not count:
        raise HTTPException(status_code=404, detail="Инвентаризация не найдена")
    return count


@router.get("/inventory-counts")
def list_counts(db: Session = Depends(get_db)) -> list[dict]:
    counts = db.scalars(
        select(InventoryCount)
        .options(selectinload(InventoryCount.warehouse))
        .order_by(InventoryCount.created_at.desc())
    ).all()
    return [count_dict(c) for c in counts]


@router.get("/inventory-counts/{count_id}")
def get_count(count_id: int, db: Session = Depends(get_db)) -> dict:
    return count_dict(_load_count(db, count_id), with_items=True)


@router.post("/inventory-counts")
def create_count(
    warehouse_id: int = Query(...),
    note: str | None = None,
    request: Request = None,
    db: Session = Depends(get_db),
) -> dict:
    """Создает инвентаризацию со снимком текущих остатков склада."""
    if not db.get(Warehouse, warehouse_id):
        raise HTTPException(status_code=404, detail="Склад не найден")
    username = current_username(request) if request else None
    count = InventoryCount(
        number=next_number(db, InventoryCount, "IC"),
        warehouse_id=warehouse_id,
        note=note,
        created_by=username,
    )
    db.add(count)
    db.flush()
    stocks = db.scalars(
        select(Stock).options(selectinload(Stock.product)).where(Stock.warehouse_id == warehouse_id)
    ).all()
    for stock in stocks:
        db.add(
            InventoryCountItem(
                inventory_count_id=count.id,
                product_id=stock.product_id,
                expected_quantity=stock.quantity or ZERO,
                unit_cost=stock.product.cost_price if stock.product else ZERO,
            )
        )
    audit(db, "inventory_count", count.id, "create", {"warehouse_id": warehouse_id}, username)
    db.commit()
    return count_dict(_load_count(db, count.id), with_items=True)


@router.patch("/inventory-counts/{count_id}")
def update_count(count_id: int, body: CountUpdateIn, request: Request, db: Session = Depends(get_db)) -> dict:
    count = _load_count(db, count_id)
    if count.status != "in_progress":
        raise HTTPException(status_code=400, detail="Инвентаризация уже закрыта")
    items_by_id = {i.id: i for i in count.items}
    for entry in body.items:
        item = items_by_id.get(entry.item_id)
        if not item:
            raise HTTPException(status_code=404, detail=f"Строка {entry.item_id} не найдена")
        item.actual_quantity = entry.actual_quantity
    db.commit()
    return count_dict(_load_count(db, count_id), with_items=True)


@router.post("/inventory-counts/{count_id}/complete")
def complete_count(count_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    """Завершение: корректирует остатки до фактических значений."""
    count = _load_count(db, count_id)
    if count.status != "in_progress":
        raise HTTPException(status_code=400, detail="Инвентаризация уже закрыта")
    username = current_username(request)
    adjusted = 0
    for item in count.items:
        if item.actual_quantity is None:
            continue
        diff = adjust_stock(
            db,
            product=item.product,
            warehouse_id=count.warehouse_id,
            actual_quantity=item.actual_quantity,
            reference_type="inventory_count",
            reference_id=count.id,
            note=f"Инвентаризация {count.number}",
            username=username,
        )
        if diff != ZERO:
            adjusted += 1
    count.status = "completed"
    count.completed_at = datetime.now(UTC)
    audit(db, "inventory_count", count.id, "status", {"status": "completed", "adjusted": adjusted}, username)
    db.commit()
    return count_dict(_load_count(db, count_id), with_items=True)


@router.post("/inventory-counts/{count_id}/cancel")
def cancel_count(count_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    count = _load_count(db, count_id)
    if count.status != "in_progress":
        raise HTTPException(status_code=400, detail="Инвентаризация уже закрыта")
    count.status = "cancelled"
    audit(db, "inventory_count", count.id, "status", {"status": "cancelled"}, current_username(request))
    db.commit()
    return count_dict(count)


# ── Audit log ─────────────────────────────────────────────────────────────────

@router.get("/audit")
def list_audit(
    entity_type: str | None = None,
    entity_id: int | None = None,
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = select(AuditLog).order_by(AuditLog.created_at.desc())
    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    if entity_id:
        query = query.where(AuditLog.entity_id == entity_id)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    logs = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {
        "items": [
            {
                "id": item.id,
                "entity_type": item.entity_type,
                "entity_id": item.entity_id,
                "action": item.action,
                "changes": item.changes,
                "username": item.username,
                "created_at": item.created_at.isoformat() if item.created_at else None,
            }
            for item in logs
        ],
        "total": total,
        "page": page,
        "per_page": per_page,
    }
