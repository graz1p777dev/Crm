"""Поставщики и клиенты (покупатели)."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import current_username
from app.db.session import get_db
from app.models.inventory import Customer, Order, PurchaseOrder, Sale, Supplier
from app.services.stock_service import audit

router = APIRouter(prefix="/admin", tags=["partners"])


class SupplierIn(BaseModel):
    name: str
    contact_person: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    tax_id: str | None = None
    payment_terms: str | None = None
    notes: str | None = None
    is_active: bool = True


class CustomerIn(BaseModel):
    name: str
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    notes: str | None = None
    discount_percent: Decimal = Decimal("0")
    client_id: int | None = None
    is_active: bool = True


def supplier_dict(s: Supplier) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "contact_person": s.contact_person,
        "phone": s.phone,
        "email": s.email,
        "address": s.address,
        "tax_id": s.tax_id,
        "payment_terms": s.payment_terms,
        "notes": s.notes,
        "is_active": s.is_active,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


def customer_dict(c: Customer) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "phone": c.phone,
        "email": c.email,
        "address": c.address,
        "notes": c.notes,
        "discount_percent": c.discount_percent,
        "client_id": c.client_id,
        "is_active": c.is_active,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


# ── Suppliers ─────────────────────────────────────────────────────────────────

@router.get("/suppliers")
def list_suppliers(search: str = "", db: Session = Depends(get_db)) -> list[dict]:
    query = select(Supplier).order_by(Supplier.name)
    if search:
        like = f"%{search}%"
        query = query.where(or_(Supplier.name.ilike(like), Supplier.phone.ilike(like)))
    return [supplier_dict(s) for s in db.scalars(query).all()]


@router.get("/suppliers/{supplier_id}")
def get_supplier(supplier_id: int, db: Session = Depends(get_db)) -> dict:
    supplier = db.get(Supplier, supplier_id)
    if not supplier:
        raise HTTPException(status_code=404, detail="Поставщик не найден")
    data = supplier_dict(supplier)
    purchases = db.scalars(
        select(PurchaseOrder)
        .where(PurchaseOrder.supplier_id == supplier_id)
        .order_by(PurchaseOrder.created_at.desc())
        .limit(20)
    ).all()
    data["purchases"] = [
        {
            "id": p.id,
            "number": p.number,
            "status": p.status,
            "total_amount": p.total_amount,
            "created_at": p.created_at.isoformat() if p.created_at else None,
        }
        for p in purchases
    ]
    return data


@router.post("/suppliers")
def create_supplier(body: SupplierIn, request: Request, db: Session = Depends(get_db)) -> dict:
    supplier = Supplier(**body.model_dump())
    db.add(supplier)
    db.flush()
    audit(db, "supplier", supplier.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return supplier_dict(supplier)


@router.patch("/suppliers/{supplier_id}")
def update_supplier(supplier_id: int, body: SupplierIn, request: Request, db: Session = Depends(get_db)) -> dict:
    supplier = db.get(Supplier, supplier_id)
    if not supplier:
        raise HTTPException(status_code=404, detail="Поставщик не найден")
    for key, value in body.model_dump().items():
        setattr(supplier, key, value)
    audit(db, "supplier", supplier.id, "update", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return supplier_dict(supplier)


@router.delete("/suppliers/{supplier_id}")
def delete_supplier(supplier_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    supplier = db.get(Supplier, supplier_id)
    if not supplier:
        raise HTTPException(status_code=404, detail="Поставщик не найден")
    in_use = db.scalar(select(func.count()).where(PurchaseOrder.supplier_id == supplier_id)) or 0
    if in_use:
        supplier.is_active = False
        audit(db, "supplier", supplier_id, "delete", {"deactivated": True}, current_username(request))
        db.commit()
        return {"ok": True, "deactivated": True}
    db.delete(supplier)
    audit(db, "supplier", supplier_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}


# ── Customers ─────────────────────────────────────────────────────────────────

@router.get("/customers")
def list_customers(
    search: str = "",
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    query = select(Customer).order_by(Customer.name)
    if search:
        like = f"%{search}%"
        query = query.where(or_(Customer.name.ilike(like), Customer.phone.ilike(like), Customer.email.ilike(like)))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    customers = db.scalars(query.offset((page - 1) * per_page).limit(per_page)).all()
    return {"items": [customer_dict(c) for c in customers], "total": total, "page": page, "per_page": per_page}


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int, db: Session = Depends(get_db)) -> dict:
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Клиент не найден")
    data = customer_dict(customer)
    orders = db.scalars(
        select(Order).where(Order.customer_id == customer_id).order_by(Order.created_at.desc()).limit(20)
    ).all()
    sales = db.scalars(
        select(Sale).where(Sale.customer_id == customer_id).order_by(Sale.created_at.desc()).limit(20)
    ).all()
    data["orders"] = [
        {
            "id": o.id,
            "number": o.number,
            "status": o.status,
            "payment_status": o.payment_status,
            "total_amount": o.total_amount,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }
        for o in orders
    ]
    data["sales"] = [
        {
            "id": s.id,
            "number": s.number,
            "total_amount": s.total_amount,
            "profit": s.profit,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        }
        for s in sales
    ]
    data["total_purchases"] = db.scalar(
        select(func.coalesce(func.sum(Sale.total_amount), 0)).where(
            Sale.customer_id == customer_id, Sale.status == "completed"
        )
    ) or Decimal("0")
    return data


@router.post("/customers")
def create_customer(body: CustomerIn, request: Request, db: Session = Depends(get_db)) -> dict:
    customer = Customer(**body.model_dump())
    db.add(customer)
    db.flush()
    audit(db, "customer", customer.id, "create", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return customer_dict(customer)


@router.patch("/customers/{customer_id}")
def update_customer(customer_id: int, body: CustomerIn, request: Request, db: Session = Depends(get_db)) -> dict:
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Клиент не найден")
    for key, value in body.model_dump().items():
        setattr(customer, key, value)
    audit(db, "customer", customer.id, "update", body.model_dump(mode="json"), current_username(request))
    db.commit()
    return customer_dict(customer)


@router.delete("/customers/{customer_id}")
def delete_customer(customer_id: int, request: Request, db: Session = Depends(get_db)) -> dict:
    customer = db.get(Customer, customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Клиент не найден")
    in_use = (db.scalar(select(func.count()).where(Order.customer_id == customer_id)) or 0) + (
        db.scalar(select(func.count()).where(Sale.customer_id == customer_id)) or 0
    )
    if in_use:
        customer.is_active = False
        audit(db, "customer", customer_id, "delete", {"deactivated": True}, current_username(request))
        db.commit()
        return {"ok": True, "deactivated": True}
    db.delete(customer)
    audit(db, "customer", customer_id, "delete", None, current_username(request))
    db.commit()
    return {"ok": True}
