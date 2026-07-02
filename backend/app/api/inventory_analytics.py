"""Аналитика продаж и склада: выручка, прибыль, топ товаров, стоимость остатков."""
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.inventory import (
    Customer,
    Order,
    Product,
    Sale,
    SaleItem,
    Stock,
    WriteOff,
)

router = APIRouter(prefix="/admin/inventory-analytics", tags=["inventory-analytics"])

ZERO = Decimal("0")


def _period_start(days: int) -> datetime:
    return datetime.now(UTC) - timedelta(days=days)


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db)) -> dict:
    now = datetime.now(UTC)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week = _period_start(7)
    month = _period_start(30)

    def sales_summary(since: datetime) -> dict:
        row = db.execute(
            select(
                func.count(Sale.id),
                func.coalesce(func.sum(Sale.total_amount), 0),
                func.coalesce(func.sum(Sale.profit), 0),
            ).where(Sale.created_at >= since, Sale.status == "completed")
        ).one()
        return {"count": row[0], "revenue": row[1], "profit": row[2]}

    stock_row = db.execute(
        select(
            func.coalesce(func.sum(Stock.quantity * Product.cost_price), 0),
            func.coalesce(func.sum(Stock.quantity * Product.retail_price), 0),
        ).join(Product, Product.id == Stock.product_id)
    ).one()

    low_stock_count = db.scalar(
        select(func.count())
        .select_from(
            select(Product.id)
            .outerjoin(Stock, Stock.product_id == Product.id)
            .where(Product.is_active == True, Product.min_stock > 0)  # noqa: E712
            .group_by(Product.id, Product.min_stock)
            .having(func.coalesce(func.sum(Stock.quantity - Stock.reserved), 0) <= Product.min_stock)
            .subquery()
        )
    ) or 0

    orders_by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())
    active_orders = sum(v for k, v in orders_by_status.items() if k in ("new", "confirmed", "paid", "shipped"))

    writeoff_month = db.scalar(
        select(func.coalesce(func.sum(WriteOff.total_cost), 0)).where(WriteOff.created_at >= month)
    ) or ZERO

    return {
        "sales_today": sales_summary(today),
        "sales_week": sales_summary(week),
        "sales_month": sales_summary(month),
        "stock_value_cost": stock_row[0],
        "stock_value_retail": stock_row[1],
        "low_stock_count": low_stock_count,
        "orders_by_status": orders_by_status,
        "active_orders": active_orders,
        "writeoffs_month_cost": writeoff_month,
        "customers_total": db.scalar(select(func.count()).select_from(Customer)) or 0,
        "products_total": db.scalar(
            select(func.count()).select_from(Product).where(Product.is_active == True)  # noqa: E712
        ) or 0,
    }


@router.get("/sales-series")
def sales_series(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)) -> list[dict]:
    since = _period_start(days)
    rows = db.execute(
        select(
            func.date_trunc("day", Sale.created_at).label("day"),
            func.count(Sale.id),
            func.coalesce(func.sum(Sale.total_amount), 0),
            func.coalesce(func.sum(Sale.profit), 0),
        )
        .where(Sale.created_at >= since, Sale.status == "completed")
        .group_by("day")
        .order_by("day")
    ).all()
    return [
        {"date": r[0].date().isoformat(), "count": r[1], "revenue": r[2], "profit": r[3]}
        for r in rows
    ]


@router.get("/top-products")
def top_products(
    days: int = Query(30, ge=1, le=365),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> list[dict]:
    since = _period_start(days)
    rows = db.execute(
        select(
            Product.id,
            Product.name,
            Product.sku,
            func.coalesce(func.sum(SaleItem.quantity), 0).label("qty"),
            func.coalesce(func.sum(SaleItem.quantity * SaleItem.unit_price), 0).label("revenue"),
            func.coalesce(func.sum(SaleItem.quantity * (SaleItem.unit_price - SaleItem.unit_cost)), 0).label("profit"),
        )
        .join(SaleItem, SaleItem.product_id == Product.id)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .where(Sale.created_at >= since, Sale.status == "completed")
        .group_by(Product.id)
        .order_by(func.sum(SaleItem.quantity * SaleItem.unit_price).desc())
        .limit(limit)
    ).all()
    return [
        {"product_id": r[0], "name": r[1], "sku": r[2], "quantity": r[3], "revenue": r[4], "profit": r[5]}
        for r in rows
    ]


@router.get("/top-customers")
def top_customers(
    days: int = Query(90, ge=1, le=365),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> list[dict]:
    since = _period_start(days)
    rows = db.execute(
        select(
            Customer.id,
            Customer.name,
            Customer.phone,
            func.count(Sale.id),
            func.coalesce(func.sum(Sale.total_amount), 0).label("revenue"),
        )
        .join(Sale, Sale.customer_id == Customer.id)
        .where(Sale.created_at >= since, Sale.status == "completed")
        .group_by(Customer.id)
        .order_by(func.sum(Sale.total_amount).desc())
        .limit(limit)
    ).all()
    return [{"customer_id": r[0], "name": r[1], "phone": r[2], "sales_count": r[3], "revenue": r[4]} for r in rows]
