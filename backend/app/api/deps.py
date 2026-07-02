"""Общие зависимости API: текущий пользователь из JWT (cookie или Bearer)."""
import base64
import hashlib
import hmac
import json
import time

from fastapi import Request

from app.core.config import settings

COOKIE_NAME = "crm_token"


def _b64url_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (4 - len(s) % 4))


def verify_token(token: str) -> dict | None:
    """Проверяет HS256 JWT, возвращает payload или None."""
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        msg = f"{header_b64}.{payload_b64}".encode()
        expected = hmac.new(settings.jwt_secret.encode(), msg, hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64url_decode(sig_b64)):
            return None
        payload = json.loads(_b64url_decode(payload_b64))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None


def current_username(request: Request) -> str | None:
    """Имя пользователя из cookie crm_token или заголовка Authorization: Bearer."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        return None
    payload = verify_token(token)
    return payload.get("sub") if payload else None
