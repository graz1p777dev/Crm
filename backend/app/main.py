import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    admin,
    catalog,
    health,
    inventory_analytics,
    notifications,
    partners,
    purchasing,
    selling,
    shop,
    slots,
    stock_docs,
    warehouse,
    webhooks,
)
from app.api import auth as auth_router
from app.api import crm_users as crm_users_router
from app.core.admin_auth import admin_auth_middleware
from app.core.config import settings
from app.core.logging import configure_logging
from app.core.rate_limit import webhook_rate_limit_middleware

configure_logging()
log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title=settings.api_title, lifespan=lifespan)
app.middleware("http")(webhook_rate_limit_middleware)
app.middleware("http")(admin_auth_middleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(health.router)
app.include_router(webhooks.router)
app.include_router(admin.router)
app.include_router(slots.router)
app.include_router(auth_router.router)
app.include_router(crm_users_router.router)
app.include_router(catalog.router)
app.include_router(partners.router)
app.include_router(warehouse.router)
app.include_router(purchasing.router)
app.include_router(selling.router)
app.include_router(stock_docs.router)
app.include_router(notifications.router)
app.include_router(inventory_analytics.router)
app.include_router(shop.router)
