"""
Who is calling? Checks the portal login for WorkFlow endpoints.

Portal tokens are issued by backend_java, and WorkFlow has no copy of its signing key. So the token
is handed to backend_java once (GET /api/access/me answers 200 only for a valid, unexpired token)
and the result is remembered for a minute. Only after backend_java has accepted the token is the
email read from it; the role then comes from the database, never from the token or the request.
"""
import base64
import hashlib
import json
import os
import time
from dataclasses import dataclass
from typing import Dict, Optional, Tuple

import httpx
from fastapi import Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db

BACKEND_JAVA_URL = os.environ.get("BACKEND_JAVA_URL", "http://127.0.0.1:8080")
_CACHE_SECONDS = 60
_cache: Dict[str, Tuple[float, str]] = {}


@dataclass
class PortalUser:
    email: str
    name: str
    role: str  # admin | employee | vendor
    user_id: Optional[int] = None


def _bit(v) -> bool:
    """MySQL bit(1) columns come back as b'\\x00' / b'\\x01'."""
    return v not in (None, 0, False, b"\x00", "0")


def _email_from_token(token: str) -> str:
    try:
        part = token.split(".")[1]
        payload = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        return str(payload.get("sub") or "").strip().lower()
    except Exception:
        return ""


def _verified_email(token: str) -> str:
    key = hashlib.sha256(token.encode()).hexdigest()
    now = time.time()
    hit = _cache.get(key)
    if hit and hit[0] > now:
        return hit[1]
    try:
        res = httpx.get(f"{BACKEND_JAVA_URL}/api/access/me", headers={"Authorization": f"Bearer {token}"}, timeout=10)
    except httpx.HTTPError:
        raise HTTPException(503, "Could not check your sign-in right now. Please try again.")
    if res.status_code >= 500:
        raise HTTPException(503, "Could not check your sign-in right now. Please try again.")
    email = _email_from_token(token) if res.status_code == 200 else ""
    if not email:
        raise HTTPException(401, "Please sign in again.")
    if len(_cache) > 2000:
        _cache.clear()
    _cache[key] = (now + _CACHE_SECONDS, email)
    return email


def require_user(request: Request, db: Session = Depends(get_db)) -> PortalUser:
    header = request.headers.get("authorization") or ""
    if not header.lower().startswith("bearer ") or not header[7:].strip():
        raise HTTPException(401, "Please sign in.")
    email = _verified_email(header[7:].strip())

    admin = db.execute(text("SELECT first_name, last_name, is_active FROM super_admin WHERE LOWER(email) = :e"),
                       {"e": email}).mappings().first()
    user = db.execute(text("SELECT user_id, first_name, last_name, user_type, is_active FROM user_details WHERE LOWER(email) = :e"),
                      {"e": email}).mappings().first()
    row = user or admin
    if not row or not _bit(row["is_active"]):
        raise HTTPException(401, "This account is not active.")
    kind = str(user["user_type"] or "") if user else "SUPER_ADMIN"
    role = {"SUPER_ADMIN": "admin", "ADMINISTRATOR": "admin", "EMPLOYEE": "employee"}.get(kind, "vendor")
    name = " ".join(x for x in (row["first_name"], row["last_name"]) if x) or email
    return PortalUser(email=email, name=name, role=role, user_id=user["user_id"] if user else None)


def require_staff(user: PortalUser = Depends(require_user)) -> PortalUser:
    """Administrators and employees; never vendors or transporters."""
    if user.role not in ("admin", "employee"):
        raise HTTPException(403, "You don't have access to this.")
    return user


def require_admin(user: PortalUser = Depends(require_user)) -> PortalUser:
    if user.role != "admin":
        raise HTTPException(403, "Only an administrator can do this.")
    return user
