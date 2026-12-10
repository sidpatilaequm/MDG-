"""
History of the master data itself, for the admin Audit Log: what happened to each customer request and each
material. Account changes, approvals and sign-ins come from backend_java's audit endpoints.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db
from routers.portal_auth import require_admin

router = APIRouter(prefix="/api/mdg-history", tags=["Audit log"], dependencies=[Depends(require_admin)])


def _page(db: Session, sql: str, count_sql: str, params: dict, page: int, size: int):
    total = db.execute(text(count_sql), params).scalar() or 0
    rows = db.execute(text(sql + " LIMIT :lim OFFSET :off"), {**params, "lim": size, "off": page * size}).mappings().all()
    return {"entries": [dict(r) for r in rows], "page": page, "totalPages": max(1, -(-total // size)), "total": total}


@router.get("/customers")
def customer_history(q: Optional[str] = None, page: int = Query(0, ge=0), size: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    where = "WHERE (:q = '' OR r.request_no LIKE :like OR r.name1 LIKE :like OR a.actor LIKE :like OR a.action LIKE :like)"
    params = {"q": (q or "").strip(), "like": f"%{(q or '').strip()}%"}
    base = f"FROM customer_request_audit a JOIN customer_requests r ON r.id = a.request_id {where}"
    return _page(db, f"SELECT a.id, a.created_at, a.action, a.actor, a.detail, r.request_no, r.name1 AS customer, r.status {base} ORDER BY a.id DESC",
                 f"SELECT COUNT(*) {base}", params, page, size)


@router.get("/materials")
def material_history(q: Optional[str] = None, page: int = Query(0, ge=0), size: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    where = "WHERE (:q = '' OR h.matnr LIKE :like OR b.maktx LIKE :like OR h.performed_by LIKE :like OR h.action LIKE :like)"
    params = {"q": (q or "").strip(), "like": f"%{(q or '').strip()}%"}
    base = f"FROM sku_history h LEFT JOIN sku_basic b ON b.matnr = h.matnr {where}"
    return _page(db, f"SELECT h.id, h.timestamp AS created_at, h.action, h.performed_by AS actor, h.notes AS detail, h.view_id, h.matnr, b.maktx AS material {base} ORDER BY h.id DESC",
                 f"SELECT COUNT(*) {base}", params, page, size)
