"""
Report: Vendor Stock (SAP bulk import).

Unlike this file's sibling reports (vendor_payment_report.py etc.), this one reads the real
`current_stock` table directly, not a `v_rpt_*` view -- current_stock is populated by
backend_java's FolderIt sync (ReportFolderSyncService), which imports vendors' own reported
stock-on-hand straight from their SAP export. It's a materials-wide, employee-facing view
across every vendor, not a single vendor's self-service report, so there's no bp_no/vendor_id
scoping like the other reports in this family.
"""
from decimal import Decimal
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db

router = APIRouter(prefix="/api/reports/vendor-stock-import", tags=["Vendor Reports"])


def _rows(db: Session, sql: str, params: Dict[str, Any]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for row in db.execute(text(sql), params).mappings():
        rec: Dict[str, Any] = {}
        for k, v in row.items():
            rec[k] = float(v) if isinstance(v, Decimal) else v
        out.append(rec)
    return out


SQL = """
SELECT vendor_no AS vendorNo, vendor_name AS vendorName, material_code AS materialCode,
       material_description AS materialDescription, plant, uom,
       total_stock_quantity AS totalStockQuantity, updated_at AS updatedAt
  FROM current_stock
 WHERE (:q IS NULL
        OR LOWER(COALESCE(material_code,''))        LIKE :like
        OR LOWER(COALESCE(material_description,'')) LIKE :like
        OR LOWER(COALESCE(vendor_name,''))           LIKE :like
        OR LOWER(COALESCE(vendor_no,''))             LIKE :like)
 ORDER BY vendor_name, material_description
"""


@router.get("")
def vendor_stock_import(
    q: Optional[str] = Query(None, description="vendor name/code or material name/code"),
    db: Session = Depends(get_db),
):
    rows = _rows(db, SQL, {"q": q, "like": f"%{(q or '').lower()}%"})
    return {
        "rows": rows,
        "totals": {
            "lineItems": len(rows),
            "totalQuantity": round(sum(r.get("totalStockQuantity") or 0 for r in rows), 2),
            "vendorCount": len({r.get("vendorNo") for r in rows if r.get("vendorNo")}),
        },
    }
