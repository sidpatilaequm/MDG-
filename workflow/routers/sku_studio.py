import csv
import io
import itertools
import json
import random
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from database import get_db
from routers import material_extras
from routers.portal_auth import require_staff
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/skus", tags=["SKU Studio"], dependencies=[Depends(require_staff)])


# ===================================================================== #
# EAN-13 / GTIN-13 Modulo-10 Helper
# ===================================================================== #
def generate_valid_ean13(seed: Optional[int] = None) -> str:
    if seed:
        prefix12 = f"890123{str(seed).zfill(6)}"[-12:]
    else:
        prefix12 = f"890123{random.randint(100000, 999999)}"
    
    digits = [int(c) for c in prefix12]
    # Pos 1, 3, 5, 7, 9, 11 (0-indexed 0, 2, 4...) * 1
    # Pos 2, 4, 6, 8, 10, 12 (0-indexed 1, 3, 5...) * 3
    s = sum(d * (1 if i % 2 == 0 else 3) for i, d in enumerate(digits))
    chk = (10 - (s % 10)) % 10
    return prefix12 + str(chk)


def is_valid_ean13(ean: Optional[str]) -> bool:
    if not ean or len(ean) != 13 or not ean.isdigit():
        return False
    digits = [int(c) for c in ean[:12]]
    s = sum(d * (1 if i % 2 == 0 else 3) for i, d in enumerate(digits))
    chk = (10 - (s % 10)) % 10
    return int(ean[12]) == chk


# ===================================================================== #
# Models / Schemas
# ===================================================================== #
class CreateSkuRequest(BaseModel):
    kind: str = "single"  # single or generic
    category_id: Optional[str] = None
    created_by: str = "Master Data Lead"

class UpdateViewRequest(BaseModel):
    data: Dict[str, Any]
    user_name: Optional[str] = "Master Data Lead"

class QueryRequest(BaseModel):
    notes: str
    raised_by: str = "Enrichment Team"

class RejectRequest(BaseModel):
    rejected_views: List[str]
    notes: str
    approver: str = "Governance Approver"

class RequestChangeRequest(BaseModel):
    notes: str
    requested_by: str

class GenerateVariantsRequest(BaseModel):
    attribute_values: Dict[str, List[str]] # e.g. {"capacity": ["3 L", "5 L"], "color": ["Black", "Silver"]}


# ===================================================================== #
# SKU Core Endpoints
# ===================================================================== #
@router.get("")
def list_skus(
    search: Optional[str] = None,
    status: Optional[str] = None,
    kind: Optional[str] = None,
    category_id: Optional[str] = None,
    db: Session = Depends(get_db)
):
    material_extras.ensure_schema(db)
    query = """
    SELECT s.matnr, s.kind, s.category_id, s.prodh, s.matkl, s.status, s.created_by, s.created_at, s.updated_at,
           b.maktx, b.brand, b.meins, b.ean11, b.mtart,
           c.name as category_name
    FROM skus s
    LEFT JOIN sku_basic b ON s.matnr = b.matnr
    LEFT JOIN categories c ON s.category_id = c.id
    WHERE 1=1
    """
    params = {}
    if search:
        query += " AND (s.matnr LIKE :s OR b.maktx LIKE :s OR b.brand LIKE :s OR b.ean11 LIKE :s)"
        params["s"] = f"%{search}%"
    if status and status != "All":
        query += " AND s.status = :status"
        params["status"] = status
    if kind and kind != "All":
        query += " AND s.kind = :kind"
        params["kind"] = kind
    if category_id:
        query += " AND s.category_id = :category_id"
        params["category_id"] = category_id
        
    query += " ORDER BY s.matnr DESC"
    rows = db.execute(text(query), params).mappings().all()
    
    # Enrich with view statuses count
    skus = []
    for r in rows:
        matnr = r["matnr"]
        v_rows = db.execute(
            text("SELECT view_id, status FROM sku_view_status WHERE matnr = :m"),
            {"m": matnr}
        ).mappings().all()
        done_count = sum(1 for v in v_rows if v["status"] == "Done")
        
        # Check variant count if generic
        var_count = 0
        if r["kind"] == "generic":
            var_row = db.execute(
                text("SELECT COUNT(*) FROM sku_variants WHERE parent_matnr = :m"),
                {"m": matnr}
            ).first()
            var_count = var_row[0] if var_row else 0
            
        skus.append({
            **dict(r),
            "views_done": done_count,
            "views_total": len(v_rows),
            "variant_count": var_count
        })
        
    return {"skus": skus, "total": len(skus)}


@router.post("")
def create_sku(payload: CreateSkuRequest, db: Session = Depends(get_db)):
    material_extras.ensure_schema(db)
    # Generate sequential 10-digit material number starting 100004531
    row = db.execute(text("SELECT MAX(CAST(matnr AS UNSIGNED)) FROM skus WHERE matnr REGEXP '^[0-9]+$'")).first()
    max_matnr = row[0] if row and row[0] else 100004530
    new_matnr = str(max_matnr + 1)
    
    # Lookup category PRODH and MATKL
    prodh = ""
    matkl = ""
    if payload.category_id:
        c_row = db.execute(
            text("SELECT prodh_code, matkl FROM categories WHERE id = :cid"),
            {"cid": payload.category_id}
        ).mappings().first()
        if c_row:
            prodh = c_row["prodh_code"] or ""
            matkl = c_row["matkl"] or ""
            
    # Insert Core SKU
    db.execute(text("""
        INSERT INTO skus (matnr, kind, category_id, prodh, matkl, status, created_by)
        VALUES (:m, :kind, :cid, :prodh, :matkl, 'Basic draft', :cb)
    """), {
        "m": new_matnr, "kind": payload.kind, "cid": payload.category_id,
        "prodh": prodh, "matkl": matkl, "cb": payload.created_by
    })
    
    # Initialize 8 View Records
    db.execute(text("INSERT INTO sku_basic (matnr, mtart, meins, mstae) VALUES (:m, 'FERT', 'EA', 'NP')"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_content (matnr, bullets, custom) VALUES (:m, '[]', '{}')"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_purchasing (matnr, bstme, plifz, webaz) VALUES (:m, 'CAR', 7, 2)"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_sales (matnr, vkorg, dwerk, vtweg, vrkme) VALUES (:m, '1000', '1100', '[\"10\",\"20\",\"30\"]', 'EA')"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_plant (matnr, werks, beskz, dismm, disls, eisbe, prctr) VALUES (:m, '1100', 'E', 'PD', 'EX', 10, 'PC_COOKWARE')"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_warehouse (matnr, lgfsb, lgnum, ltkze, lety1, lhmg1, pickunit) VALUES (:m, 'FG01', 'W01', 'RCK', 'E1', 24, 'EA')"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_finance (matnr, bklas, vprsv, peinh, losgr, ekalr, hkmat) VALUES (:m, '7920', 'S', 1, 100, 1, 1)"), {"m": new_matnr})
    db.execute(text("INSERT INTO sku_tax (matnr, steuc, gst, taxm1) VALUES (:m, '76151011', '18%', '1')"), {"m": new_matnr})
    
    # Initialize View Statuses (Basic: To do, All others: Not started)
    views = [
        ('basic', 'To do', 'Master Data Lead'),
        ('hierarchy', 'Not started', 'Master Data Lead'),
        ('content', 'Not started', 'Catalog Lead'),
        ('purchasing', 'Not started', 'Purchasing Lead'),
        ('sales', 'Not started', 'Sales Lead'),
        ('plant', 'Not started', 'Plant Manager'),
        ('warehouse', 'Not started', 'Warehouse Lead'),
        ('packing', 'Not started', 'Warehouse Lead'),
        ('finance', 'Not started', 'Finance Controller'),
        ('tax', 'Not started', 'Tax Officer')
    ]
    for vid, st, asn in views:
        db.execute(text("""
            INSERT INTO sku_view_status (matnr, view_id, status, assignee)
            VALUES (:m, :vid, :st, :asn)
        """), {"m": new_matnr, "vid": vid, "st": st, "asn": asn})
        
    # Log History
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'SKU Created', 'basic', :cb, 'Initial SKU shell generated in Basic draft state')
    """), {"m": new_matnr, "cb": payload.created_by})
    
    db.commit()
    return {"matnr": new_matnr, "message": f"SKU {new_matnr} created successfully"}


@router.get("/{matnr}")
def get_sku_detail(matnr: str, db: Session = Depends(get_db)):
    material_extras.ensure_schema(db)
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, f"SKU {matnr} not found")
        
    basic = db.execute(text("SELECT * FROM sku_basic WHERE matnr = :m"), {"m": matnr}).mappings().first()
    content = db.execute(text("SELECT * FROM sku_content WHERE matnr = :m"), {"m": matnr}).mappings().first()
    purchasing = db.execute(text("SELECT * FROM sku_purchasing WHERE matnr = :m"), {"m": matnr}).mappings().first()
    sales = db.execute(text("SELECT * FROM sku_sales WHERE matnr = :m"), {"m": matnr}).mappings().first()
    plant = db.execute(text("SELECT * FROM sku_plant WHERE matnr = :m"), {"m": matnr}).mappings().first()
    warehouse = db.execute(text("SELECT * FROM sku_warehouse WHERE matnr = :m"), {"m": matnr}).mappings().first()
    finance = db.execute(text("SELECT * FROM sku_finance WHERE matnr = :m"), {"m": matnr}).mappings().first()
    tax_view = db.execute(text("SELECT * FROM sku_tax WHERE matnr = :m"), {"m": matnr}).mappings().first()
    
    # Relational entities
    variants = db.execute(text("SELECT * FROM sku_variants WHERE parent_matnr = :m ORDER BY id"), {"m": matnr}).mappings().all()
    uoms = db.execute(text("SELECT * FROM sku_uoms WHERE matnr = :m ORDER BY id"), {"m": matnr}).mappings().all()
    images = db.execute(text("SELECT * FROM sku_images WHERE matnr = :m ORDER BY position"), {"m": matnr}).mappings().all()
    view_statuses = db.execute(text("""
        SELECT vs.*, vr.view_name, vr.team_id, vr.workflow_id, t.name as team_name, t.lead_name 
        FROM sku_view_status vs
        JOIN view_routing vr ON vs.view_id = vr.view_id
        JOIN teams t ON vr.team_id = t.id
        WHERE vs.matnr = :m
        ORDER BY vr.order_index
    """), {"m": matnr}).mappings().all()
    history = db.execute(text("SELECT * FROM sku_history WHERE matnr = :m ORDER BY timestamp DESC"), {"m": matnr}).mappings().all()
    allocations = db.execute(text("""
        SELECT ca.*, c.name as channel_name, c.pricing_rule, c.discount_pct, c.required_fields
        FROM channel_allocations ca
        JOIN channels c ON ca.channel_id = c.id
        WHERE ca.matnr = :m
    """), {"m": matnr}).mappings().all()
    
    # Category info
    cat_info = None
    if sku["category_id"]:
        cat_info = db.execute(text("SELECT * FROM categories WHERE id = :cid"), {"cid": sku["category_id"]}).mappings().first()
        
    return {
        "sku": dict(sku),
        "category": dict(cat_info) if cat_info else None,
        "views": {
            "basic": dict(basic) if basic else {},
            "content": dict(content) if content else {},
            "purchasing": dict(purchasing) if purchasing else {},
            "sales": dict(sales) if sales else {},
            "plant": dict(plant) if plant else {},
            "warehouse": dict(warehouse) if warehouse else {},
            "finance": dict(finance) if finance else {},
            "tax": dict(tax_view) if tax_view else {},
            **material_extras.get_step_data(db, matnr),
        },
        "variants": [dict(v) for v in variants],
        "uoms": [dict(u) for u in uoms],
        "images": [dict(img) for img in images],
        "view_statuses": [dict(vs) for vs in view_statuses],
        "history": [dict(h) for h in history],
        "channel_allocations": [dict(a) for a in allocations]
    }


# ===================================================================== #
# View Data Updates & Field Validation
# ===================================================================== #
@router.put("/{matnr}/views/{vid}")
def update_view(matnr: str, vid: str, payload: UpdateViewRequest, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")
        
    table_map = {
        "basic": "sku_basic",
        "content": "sku_content",
        "purchasing": "sku_purchasing",
        "sales": "sku_sales",
        "plant": "sku_plant",
        "warehouse": "sku_warehouse",
        "finance": "sku_finance",
        "tax": "sku_tax"
    }
    if vid in material_extras.NEW_STEPS:
        material_extras.save_step(db, matnr, vid, payload.data)
        db.execute(text("UPDATE sku_view_status SET status = 'In progress', updated_at = NOW() WHERE matnr = :m AND view_id = :vid AND status = 'To do'"),
                   {"m": matnr, "vid": vid})
        db.commit()
        return {"message": f"View {vid} updated successfully"}

    table = table_map.get(vid)
    if not table:
        raise HTTPException(400, f"Invalid view ID: {vid}")
        
    data = payload.data
    
    # Get valid columns for this table to prevent updating non-existent fields or matnr
    col_rows = db.execute(text(f"SHOW COLUMNS FROM {table}")).mappings().all()
    valid_cols = {r["Field"] for r in col_rows if r["Field"] != "matnr"}

    clean_data = {}
    for k, v in data.items():
        if k not in valid_cols:
            continue
        if k == "bullets":
            if isinstance(v, list):
                clean_data[k] = json.dumps([str(x).strip() for x in v if str(x).strip()])
            elif isinstance(v, str):
                v_str = v.strip()
                if v_str.startswith("[") and v_str.endswith("]"):
                    try:
                        parsed = json.loads(v_str)
                        if isinstance(parsed, list):
                            clean_data[k] = json.dumps([str(x).strip() for x in parsed if str(x).strip()])
                        else:
                            clean_data[k] = json.dumps([v_str])
                    except Exception:
                        clean_data[k] = json.dumps([line.strip() for line in v.splitlines() if line.strip()])
                else:
                    clean_data[k] = json.dumps([line.strip() for line in v.splitlines() if line.strip()])
            else:
                clean_data[k] = "[]"
        elif k == "custom":
            if isinstance(v, dict):
                clean_data[k] = json.dumps(v)
            elif isinstance(v, str):
                v_str = v.strip()
                if v_str.startswith("{") and v_str.endswith("}"):
                    try:
                        parsed = json.loads(v_str)
                        clean_data[k] = json.dumps(parsed if isinstance(parsed, dict) else {})
                    except Exception:
                        clean_data[k] = "{}"
                else:
                    clean_data[k] = "{}"
            else:
                clean_data[k] = "{}"
        elif k == "vtweg":
            if isinstance(v, list):
                clean_data[k] = json.dumps(v)
            elif isinstance(v, str):
                v_str = v.strip()
                if v_str.startswith("[") and v_str.endswith("]"):
                    try:
                        clean_data[k] = json.dumps(json.loads(v_str))
                    except Exception:
                        clean_data[k] = json.dumps([v_str])
                else:
                    clean_data[k] = json.dumps([v_str])
            else:
                clean_data[k] = "[]"
        else:
            if isinstance(v, (dict, list)):
                clean_data[k] = json.dumps(v)
            else:
                clean_data[k] = v

    # Dynamic volum calculation on basic view: L * W * H / 1000
    if vid == "basic":
        l = float(clean_data.get("laeng") or 0)
        w = float(clean_data.get("breit") or 0)
        h = float(clean_data.get("hoehe") or 0)
        if l and w and h:
            clean_data["volum"] = round((l * w * h) / 1000.0, 3)

    # Update view table
    set_clauses = [f"{k} = :{k}" for k in clean_data.keys()]
    if set_clauses:
        sql = f"UPDATE {table} SET {', '.join(set_clauses)} WHERE matnr = :matnr"
        db.execute(text(sql), {**clean_data, "matnr": matnr})
        
    # Update view status to "In progress" if it was "To do"
    vs = db.execute(
        text("SELECT status FROM sku_view_status WHERE matnr = :m AND view_id = :vid"),
        {"m": matnr, "vid": vid}
    ).mappings().first()
    if vs and vs["status"] == "To do":
        db.execute(
            text("UPDATE sku_view_status SET status = 'In progress', updated_at = NOW() WHERE matnr = :m AND view_id = :vid"),
            {"m": matnr, "vid": vid}
        )
        
    db.commit()
    return {"message": f"View {vid} updated successfully"}


# ===================================================================== #
# Variant Management (Cartesian Product & Barcode)
# ===================================================================== #
@router.post("/{matnr}/generate-variants")
def generate_variants(matnr: str, payload: GenerateVariantsRequest, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")
    if sku["kind"] != "generic":
        raise HTTPException(400, "Can only generate variants for generic SKUs")
        
    attr_dict = payload.attribute_values  # e.g. {"capacity": ["3 L", "5 L"], "color": ["Black"]}
    if not attr_dict:
        raise HTTPException(400, "No attributes provided")
        
    keys = list(attr_dict.keys())
    value_lists = [attr_dict[k] for k in keys]
    combinations = list(itertools.product(*value_lists))
    
    # Fetch base description from basic data
    basic = db.execute(text("SELECT maktx FROM sku_basic WHERE matnr = :m"), {"m": matnr}).mappings().first()
    base_desc = basic["maktx"] if basic and basic["maktx"] else f"Material {matnr}"
    
    # Clear existing variants or append
    db.execute(text("DELETE FROM sku_variants WHERE parent_matnr = :m"), {"m": matnr})
    
    created_variants = []
    for idx, combo in enumerate(combinations, start=1):
        v_matnr = f"{matnr}-{str(idx).zfill(3)}"
        comb_dict = {keys[i]: combo[i] for i in range(len(keys))}
        variant_title = f"{base_desc} ({', '.join(combo)})"
        ean = generate_valid_ean13(seed=int(matnr) * 100 + idx)
        
        db.execute(text("""
            INSERT INTO sku_variants (parent_matnr, variant_matnr, variant_title, attributes_json, ean, mrp, is_active)
            VALUES (:pm, :vm, :vt, :aj, :ean, 0.00, 1)
        """), {
            "pm": matnr, "vm": v_matnr, "vt": variant_title,
            "aj": json.dumps(comb_dict), "ean": ean
        })
        created_variants.append({"variant_matnr": v_matnr, "title": variant_title, "ean": ean, "attributes": comb_dict})
        
    db.commit()
    return {"parent_matnr": matnr, "variants_created": len(created_variants), "variants": created_variants}


@router.post("/generate-ean")
def generate_ean_endpoint():
    ean = generate_valid_ean13()
    return {"ean": ean}


class WorkflowActionRequest(BaseModel):
    user_name: str = "Department Approver"
    comment: Optional[str] = None


def validate_view_data(db: Session, matnr: str, vid: str, sku: dict) -> List[str]:
    if vid in material_extras.NEW_STEPS:
        return material_extras.validate_step(db, matnr, vid)
    errors = []
    if vid == "basic":
        basic = db.execute(text("SELECT * FROM sku_basic WHERE matnr = :m"), {"m": matnr}).mappings().first()
        if not basic:
            return ["Basic data is missing"]
        if not basic.get("maktx") or len(basic.get("maktx", "").strip()) == 0:
            errors.append("Commercial Description (maktx) is required (max 40 chars)")
        if len(basic.get("maktx", "")) > 40:
            errors.append("Commercial Description exceeds 40 characters")
        if not basic.get("brand"):
            errors.append("Brand name is required")
        if not basic.get("meins"):
            errors.append("Base UoM is required")
        nt = float(basic.get("ntgew") or 0)
        br = float(basic.get("brgew") or 0)
        if nt > br:
            errors.append(f"Net weight ({nt} kg) cannot exceed Gross weight ({br} kg)")
        if sku.get("kind") == "single":
            if not basic.get("ean11") or not is_valid_ean13(basic.get("ean11")):
                errors.append("Valid GS1 EAN-13 barcode required for Single SKU")
        else:
            variants = db.execute(text("SELECT * FROM sku_variants WHERE parent_matnr = :m"), {"m": matnr}).mappings().all()
            if not variants:
                errors.append("Generic SKU requires at least one generated variant row")
            for v in variants:
                if not is_valid_ean13(v.get("ean")):
                    errors.append(f"Variant {v['variant_matnr']} requires a valid EAN-13 barcode")
    elif vid == "content":
        c = db.execute(text("SELECT * FROM sku_content WHERE matnr = :m"), {"m": matnr}).mappings().first()
        raw_bullets = c.get("bullets") if c else None
        bullets = []
        if raw_bullets:
            try:
                bullets = json.loads(raw_bullets) if isinstance(raw_bullets, str) else list(raw_bullets)
            except Exception:
                bullets = [b.strip() for b in str(raw_bullets).splitlines() if b.strip()]
        if len(bullets) < 3:
            errors.append("Catalog view requires at least 3 key feature bullets")
        if not c or not c.get("c_netqty"):
            errors.append("Net quantity declaration (Legal Metrology) is required")
    elif vid == "purchasing":
        p = db.execute(text("SELECT * FROM sku_purchasing WHERE matnr = :m"), {"m": matnr}).mappings().first()
        s = db.execute(text("SELECT dlp FROM sku_sales WHERE matnr = :m"), {"m": matnr}).mappings().first()
        netpr = float(p.get("netpr") or 0) if p else 0
        dlp = float(s.get("dlp") or 0) if s else 0
        if dlp and netpr > dlp:
            errors.append(f"Net purchase price (₹{netpr}) cannot exceed Dealer price (₹{dlp})")
    elif vid == "sales":
        s = db.execute(text("SELECT * FROM sku_sales WHERE matnr = :m"), {"m": matnr}).mappings().first()
        mrp = float(s.get("mrp") or 0) if s else 0
        dlp = float(s.get("dlp") or 0) if s else 0
        if dlp > mrp:
            errors.append(f"Dealer price (₹{dlp}) cannot exceed MRP (₹{mrp})")
    elif vid == "tax":
        t_row = db.execute(text("SELECT * FROM sku_tax WHERE matnr = :m"), {"m": matnr}).mappings().first()
        hsn = t_row.get("steuc") if t_row else ""
        if not hsn or len(hsn) != 8 or not hsn.isdigit():
            errors.append("HSN Code must be exactly 8 numeric digits")
    return errors


def trigger_workflow_request(db: Session, matnr: str, vid: str, user_name: str) -> int:
    import models
    from routers.requests import _build_workflow_snapshot
    from datetime import datetime, timedelta

    vr = db.execute(text("SELECT * FROM view_routing WHERE view_id = :vid"), {"vid": vid}).mappings().first()
    if not vr or not vr.get("workflow_id"):
        raise HTTPException(500, f"Workflow not configured for view {vid}")

    wf_id = vr["workflow_id"]
    wf = db.query(models.Workflow).filter(models.Workflow.id == wf_id).first()
    if not wf or not wf.is_active:
        raise HTTPException(500, f"Workflow #{wf_id} is inactive or not found")

    basic = db.execute(text("SELECT maktx FROM sku_basic WHERE matnr = :m"), {"m": matnr}).mappings().first()
    maktx = basic.get("maktx") if basic else "Material"

    req = models.WorkflowRequest(
        title=f"Material {matnr}: {vr['view_name']} Approval",
        description=f"Approval request for {vr['view_name']} of material {matnr} ({maktx}). Submitted by {user_name}.",
        document_name=None,
        document_url=None,
        document_type="material",
        folder_path=None,
        amount=None,
        department=vr["team_id"],
        request_type="material_view",
        request_metadata={"matnr": matnr, "view_id": vid, "maktx": maktx},
        workflow_id=wf.id,
        submitter_id=2,
        current_stage=0,
        workflow_snapshot=_build_workflow_snapshot(wf),
    )
    db.add(req)
    db.flush()

    now = datetime.utcnow()
    sorted_stages = sorted(wf.stages, key=lambda s: s.order)
    for idx, stage_def in enumerate(sorted_stages):
        r_stage = models.RequestStage(
            request_id=req.id,
            stage_order=stage_def.order,
            status=models.RequestStatus.pending,
            stage_id=stage_def.id,
            started_at=now if idx == 0 else None,
            sla_deadline=(now + timedelta(hours=stage_def.sla_hours or 48)) if idx == 0 else None,
        )
        db.add(r_stage)
    db.flush()

    db.execute(text("""
        UPDATE sku_view_status 
        SET status = 'In Approval', request_id = :req_id, updated_at = NOW() 
        WHERE matnr = :m AND view_id = :vid
    """), {"m": matnr, "vid": vid, "req_id": req.id})

    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Submitted to Workflow', :vid, :pb, :notes)
    """), {
        "m": matnr,
        "vid": vid,
        "pb": user_name,
        "notes": f"Triggered workflow '{wf.name}' (Request #{req.id}). Step is now In Approval."
    })

    db.commit()
    return req.id


# ===================================================================== #
# Governance State Machine Transitions & Workflows
# ===================================================================== #
@router.post("/{matnr}/submit-basic")
def submit_basic_view(matnr: str, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")
        
    errors = validate_view_data(db, matnr, "basic", sku)
    if errors:
        raise HTTPException(400, detail={"errors": errors})
        
    req_id = trigger_workflow_request(db, matnr, "basic", "Master Data Lead")
    
    return {"matnr": matnr, "view_id": "basic", "status": "In Approval", "request_id": req_id, "message": f"Basic data submitted for approval (Workflow Request #{req_id})."}


@router.post("/{matnr}/views/{vid}/submit-workflow")
def submit_view_workflow(matnr: str, vid: str, payload: UpdateViewRequest, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")

    # Check that previous step is already Done
    cur = db.execute(text("SELECT order_index FROM view_routing WHERE view_id = :vid"), {"vid": vid}).mappings().first()
    if cur and cur["order_index"] > 1:
        prev = db.execute(text("SELECT view_id, view_name FROM view_routing WHERE order_index = :prev_idx"), {"prev_idx": cur["order_index"] - 1}).mappings().first()
        if prev:
            prev_status = db.execute(text("SELECT status FROM sku_view_status WHERE matnr = :m AND view_id = :pvid"), {"m": matnr, "pvid": prev["view_id"]}).mappings().first()
            if not prev_status or prev_status["status"] != "Done":
                raise HTTPException(400, detail={"errors": [f"Cannot submit '{vid}'. Step '{prev['view_name']}' must be approved first."]})

    errors = validate_view_data(db, matnr, vid, sku)
    if errors:
        raise HTTPException(400, detail={"errors": errors})

    user_name = payload.user_name or "Team Member"
    req_id = trigger_workflow_request(db, matnr, vid, user_name)

    return {
        "matnr": matnr,
        "view_id": vid,
        "view_status": "In Approval",
        "request_id": req_id,
        "message": f"Submitted to workflow #{req_id} for approval"
    }


def advance_view_workflow(db: Session, matnr: str, vid: str):
    """
    Marks current view Done, sequentially unlocks the next step to 'To do',
    advances SKU status from 'Basic draft' to 'In review', and when every step is Done,
    sets SKU status to 'Pending approval'.
    """
    cur = db.execute(text("SELECT order_index FROM view_routing WHERE view_id = :vid"), {"vid": vid}).mappings().first()
    next_view = None
    if cur:
        next_view = db.execute(text("SELECT view_id, view_name FROM view_routing WHERE order_index = :nxt_idx"), {"nxt_idx": cur["order_index"] + 1}).mappings().first()

    db.execute(text("UPDATE sku_view_status SET status = 'Done', updated_at = NOW() WHERE matnr = :m AND view_id = :vid"), {"m": matnr, "vid": vid})

    if next_view:
        db.execute(text("""
            UPDATE sku_view_status 
            SET status = 'To do', updated_at = NOW() 
            WHERE matnr = :m AND view_id = :nxt_vid AND status = 'Not started'
        """), {"m": matnr, "nxt_vid": next_view["view_id"]})

    if vid == "basic":
        db.execute(text("UPDATE skus SET status = 'In review', updated_at = NOW() WHERE matnr = :m"), {"m": matnr})

    all_vs = db.execute(text("SELECT status FROM sku_view_status WHERE matnr = :m"), {"m": matnr}).mappings().all()
    all_done = len(all_vs) >= 8 and all(v["status"] == "Done" for v in all_vs)
    if all_done:
        db.execute(text("UPDATE skus SET status = 'Pending approval', updated_at = NOW() WHERE matnr = :m"), {"m": matnr})

    sku_row = db.execute(text("SELECT status FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    new_sku_status = sku_row["status"] if sku_row else "In review"

    return next_view, all_done, new_sku_status


@router.post("/{matnr}/views/{vid}/approve-workflow")
def approve_view_workflow(matnr: str, vid: str, payload: WorkflowActionRequest, db: Session = Depends(get_db)):
    vs = db.execute(text("SELECT request_id FROM sku_view_status WHERE matnr = :m AND view_id = :vid"), {"m": matnr, "vid": vid}).mappings().first()
    req_id = vs["request_id"] if vs else None

    if req_id:
        from routers.requests import take_action_by_user
        try:
            take_action_by_user(
                req_id=req_id,
                action="approved",
                user_id=2,
                comment=payload.comment or f"Approved step {vid} for {matnr} by {payload.user_name}",
                db=db
            )
        except Exception:
            pass

    next_view, all_done, new_sku_status = advance_view_workflow(db, matnr, vid)
    next_msg = f" Next step '{next_view['view_name']}' is now eligible." if next_view else (" All steps complete! Ready for final Governance release." if all_done else "")

    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Workflow Approved', :vid, :pb, :notes)
    """), {
        "m": matnr,
        "vid": vid,
        "pb": payload.user_name,
        "notes": f"Step '{vid}' approved by {payload.user_name}.{next_msg}"
    })
    db.commit()

    return {
        "matnr": matnr,
        "view_id": vid,
        "view_status": "Done",
        "next_view": dict(next_view) if next_view else None,
        "sku_status": new_sku_status,
        "message": f"Step approved.{next_msg}"
    }


@router.post("/{matnr}/views/{vid}/reject-workflow")
def reject_view_workflow(matnr: str, vid: str, payload: WorkflowActionRequest, db: Session = Depends(get_db)):
    vs = db.execute(text("SELECT request_id FROM sku_view_status WHERE matnr = :m AND view_id = :vid"), {"m": matnr, "vid": vid}).mappings().first()
    req_id = vs["request_id"] if vs else None
    comment = payload.comment or f"Rejected by {payload.user_name}"

    if req_id:
        from routers.requests import take_action_by_user
        try:
            take_action_by_user(
                req_id=req_id,
                action="rejected",
                user_id=2,
                comment=comment,
                db=db
            )
        except Exception:
            pass

    db.execute(text("""
        UPDATE sku_view_status 
        SET status = 'Rejected', notes = :notes, updated_at = NOW() 
        WHERE matnr = :m AND view_id = :vid
    """), {"m": matnr, "vid": vid, "notes": comment})

    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Workflow Rejected', :vid, :pb, :notes)
    """), {"m": matnr, "vid": vid, "pb": payload.user_name, "notes": comment})

    db.commit()
    return {"matnr": matnr, "view_id": vid, "view_status": "Rejected", "message": "Step rejected"}


@router.post("/{matnr}/views/{vid}/complete")
def complete_view(matnr: str, vid: str, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT * FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")
        
    errors = validate_view_data(db, matnr, vid, sku)
    if errors:
        raise HTTPException(400, detail={"errors": errors})
        
    next_view, all_done, new_sku_status = advance_view_workflow(db, matnr, vid)
    next_msg = f" Next step '{next_view['view_name']}' is now eligible." if next_view else (" All steps complete! Ready for final Governance release." if all_done else "")

    # Log History
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'View Completed', :vid, 'Team Member', :notes)
    """), {"m": matnr, "vid": vid, "notes": f"View {vid} marked Done.{next_msg}"})
    
    db.commit()
    return {"matnr": matnr, "view_id": vid, "view_status": "Done", "sku_status": new_sku_status}
    
    db.commit()
    return {"matnr": matnr, "view_id": vid, "view_status": "Done", "sku_status": new_sku_status}


@router.post("/{matnr}/views/{vid}/query")
def raise_query(matnr: str, vid: str, payload: QueryRequest, db: Session = Depends(get_db)):
    # Any team can raise a query back to Master Data
    db.execute(text("""
        UPDATE sku_view_status 
        SET status = 'Query', notes = :notes, updated_at = NOW() 
        WHERE matnr = :m AND view_id = 'basic'
    """), {"m": matnr, "notes": f"Query raised by {payload.raised_by} on {vid}: {payload.notes}"})
    
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Query Raised', :vid, :pb, :notes)
    """), {"m": matnr, "vid": vid, "pb": payload.raised_by, "notes": payload.notes})
    
    db.commit()
    return {"message": "Query raised to Master Data team successfully"}


@router.post("/{matnr}/resolve-query")
def resolve_query(matnr: str, payload: QueryRequest, db: Session = Depends(get_db)):
    db.execute(text("""
        UPDATE sku_view_status 
        SET status = 'Done', notes = NULL, updated_at = NOW() 
        WHERE matnr = :m AND view_id = 'basic'
    """), {"m": matnr})
    
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Query Resolved', 'basic', :pb, :notes)
    """), {"m": matnr, "pb": payload.raised_by, "notes": payload.notes})
    
    db.commit()
    return {"message": "Query resolved by Master Data team"}


@router.post("/{matnr}/approve")
def approve_sku(matnr: str, payload: Optional[RejectRequest] = None, db: Session = Depends(get_db)):
    sku = db.execute(text("SELECT status FROM skus WHERE matnr = :m"), {"m": matnr}).mappings().first()
    if not sku:
        raise HTTPException(404, "SKU not found")
        
    db.execute(text("UPDATE skus SET status = 'Approved', updated_at = NOW() WHERE matnr = :m"), {"m": matnr})
    
    # Auto-allocate to active channels
    channels = db.execute(text("SELECT id FROM channels WHERE is_active = 1")).mappings().all()
    for ch in channels:
        db.execute(text("""
            INSERT IGNORE INTO channel_allocations (channel_id, matnr, is_active)
            VALUES (:cid, :m, 1)
        """), {"cid": ch["id"], "m": matnr})
        
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'SKU Approved', NULL, 'Governance Approver', 'SKU approved and officially released for omnichannel feeds and SAP load export.')
    """), {"m": matnr})
    
    db.commit()
    return {"matnr": matnr, "status": "Approved", "message": "SKU approved successfully"}


@router.post("/{matnr}/reject")
def reject_sku(matnr: str, payload: RejectRequest, db: Session = Depends(get_db)):
    # Approver returns specific views
    for vid in payload.rejected_views:
        db.execute(text("""
            UPDATE sku_view_status 
            SET status = 'Returned', notes = :notes, updated_at = NOW() 
            WHERE matnr = :m AND view_id = :vid
        """), {"m": matnr, "vid": vid, "notes": payload.notes})
        
    db.execute(text("UPDATE skus SET status = 'In enrichment', updated_at = NOW() WHERE matnr = :m"), {"m": matnr})
    
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'SKU Sent Back', NULL, :appr, :notes)
    """), {"m": matnr, "appr": payload.approver, "notes": f"Returned views: {', '.join(payload.rejected_views)}. Note: {payload.notes}"})
    
    db.commit()
    return {"matnr": matnr, "status": "In enrichment", "message": "SKU returned for revisions"}


@router.post("/{matnr}/views/{vid}/request-change")
def request_change(matnr: str, vid: str, payload: RequestChangeRequest, db: Session = Depends(get_db)):
    db.execute(text("""
        UPDATE sku_view_status 
        SET status = 'In progress', notes = :notes, updated_at = NOW() 
        WHERE matnr = :m AND view_id = :vid
    """), {"m": matnr, "vid": vid, "notes": payload.notes})
    
    db.execute(text("UPDATE skus SET status = 'In enrichment', updated_at = NOW() WHERE matnr = :m"), {"m": matnr})
    
    db.execute(text("""
        INSERT INTO sku_history (matnr, action, view_id, performed_by, notes)
        VALUES (:m, 'Change Requested', :vid, :pb, :notes)
    """), {"m": matnr, "vid": vid, "pb": payload.requested_by, "notes": payload.notes})
    
    db.commit()
    return {"matnr": matnr, "status": "In enrichment", "message": f"Change request opened for view {vid}"}


# ===================================================================== #
# Channels & Live Feeds Engine
# ===================================================================== #
@router.get("/channels/overview")
def get_channels_overview(db: Session = Depends(get_db)):
    channels = db.execute(text("SELECT * FROM channels")).mappings().all()
    out = []
    for ch in channels:
        cid = ch["id"]
        alloc_count = db.execute(text("SELECT COUNT(*) FROM channel_allocations WHERE channel_id = :cid AND is_active = 1"), {"cid": cid}).first()[0]
        recent_feed = db.execute(text("SELECT * FROM channel_feeds WHERE channel_id = :cid ORDER BY generated_at DESC LIMIT 1"), {"cid": cid}).mappings().first()
        out.append({
            **dict(ch),
            "allocated_skus": alloc_count,
            "latest_feed": dict(recent_feed) if recent_feed else None
        })
    return {"channels": out}


@router.post("/channels/{channel_id}/generate-feed")
def generate_channel_feed(channel_id: str, db: Session = Depends(get_db)):
    channel = db.execute(text("SELECT * FROM channels WHERE id = :cid"), {"cid": channel_id}).mappings().first()
    if not channel:
        raise HTTPException(404, "Channel not found")
        
    discount = float(channel["discount_pct"] or 0)
    
    # Query approved and allocated SKUs
    query = """
    SELECT s.matnr, s.kind, b.maktx, b.brand, b.ean11,
           c.c_title, c.c_short, c.c_long, c.c_netqty, c.c_mfr, c.bullets,
           sa.mrp, sa.dlp,
           t.steuc as hsn_code, t.gst
    FROM channel_allocations ca
    JOIN skus s ON ca.matnr = s.matnr
    JOIN sku_basic b ON s.matnr = b.matnr
    LEFT JOIN sku_content c ON s.matnr = c.matnr
    LEFT JOIN sku_sales sa ON s.matnr = sa.matnr
    LEFT JOIN sku_tax t ON s.matnr = t.matnr
    WHERE ca.channel_id = :cid AND ca.is_active = 1 AND s.status = 'Approved'
    """
    rows = db.execute(text(query), {"cid": channel_id}).mappings().all()
    
    feed_rows = []
    for r in rows:
        mrp = float(r["mrp"] or 0)
        # Price rule: Base price - discount %
        channel_price = round(mrp * (1.0 - (discount / 100.0)), 2)
        
        feed_rows.append({
            "SKU_ID": r["matnr"],
            "Title": r["c_title"] or r["maktx"],
            "Brand": r["brand"],
            "EAN_Barcode": r["ean11"] or "SEE_VARIANTS",
            "HSN": r["hsn_code"],
            "MRP": mrp,
            "Channel_Price": channel_price,
            "Net_Quantity": r["c_netqty"] or "1 N",
            "Manufacturer": r["c_mfr"] or ""
        })
        
    # Build CSV output
    output = io.StringIO()
    if feed_rows:
        writer = csv.DictWriter(output, fieldnames=list(feed_rows[0].keys()))
        writer.writeheader()
        writer.writerows(feed_rows)
    csv_content = output.getvalue()
    
    # Record snapshot in channel_feeds
    feed_name = f"{channel_id}_feed_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    db.execute(text("""
        INSERT INTO channel_feeds (channel_id, feed_name, format, file_content, sku_count)
        VALUES (:cid, :fn, 'CSV', :fc, :cnt)
    """), {"cid": channel_id, "fn": feed_name, "fc": csv_content, "cnt": len(feed_rows)})
    db.commit()
    
    return {
        "channel": channel["name"],
        "feed_name": feed_name,
        "sku_count": len(feed_rows),
        "preview": feed_rows[:5],
        "csv": csv_content
    }


# ===================================================================== #
# SAP Load File Export (LSMW / Migration Cockpit Format)
# ===================================================================== #
@router.get("/export/sap-load-file", response_class=PlainTextResponse)
def export_sap_load_file(db: Session = Depends(get_db)):
    """
    Produces normalized SAP Migration Cockpit CSV with columns:
    MATNR, PARENT, ITEM_TYPE, SAP_TABLE, SAP_FIELD, LABEL, VALUE
    """
    query = """
    SELECT s.matnr, s.kind, s.prodh, s.matkl,
           b.mtart, b.maktx, b.brand, b.mfrpn, b.bismt, b.meins, b.ean11, b.mstae, b.brgew, b.ntgew,
           p.werks, p.beskz, p.dismm, p.dispo,
           sa.vkorg, sa.dwerk, sa.mrp, sa.dlp,
           f.bklas, f.vprsv, f.stprs,
           t.steuc
    FROM skus s
    JOIN sku_basic b ON s.matnr = b.matnr
    LEFT JOIN sku_plant p ON s.matnr = p.matnr
    LEFT JOIN sku_sales sa ON s.matnr = sa.matnr
    LEFT JOIN sku_finance f ON s.matnr = f.matnr
    LEFT JOIN sku_tax t ON s.matnr = t.matnr
    WHERE s.status = 'Approved'
    ORDER BY s.matnr
    """
    material_extras.ensure_schema(db)
    rows = db.execute(text(query)).mappings().all()
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["MATNR", "PARENT", "ITEM_TYPE", "SAP_TABLE", "SAP_FIELD", "LABEL", "VALUE"])
    
    for r in rows:
        matnr = r["matnr"]
        kind_label = "GENERIC (01)" if r["kind"] == "generic" else "SINGLE (00)"
        
        mappings = [
            ("MARA", "ATTYP", "Article category", "01" if r["kind"] == "generic" else "00"),
            ("MARA", "PRDHA", "Product hierarchy", r["prodh"] or ""),
            ("MARA", "MATKL", "Material group", r["matkl"] or ""),
            ("MARA", "MTART", "Material type", r["mtart"] or "FERT"),
            ("MAKT", "MAKTX", "Description", r["maktx"] or ""),
            ("MARA", "MEINS", "Base Unit", r["meins"] or "EA"),
            ("MARA", "EAN11", "EAN / GTIN-13", r["ean11"] or ""),
            ("MARA", "BRGEW", "Gross weight", str(r["brgew"] or 0)),
            ("MARA", "NTGEW", "Net weight", str(r["ntgew"] or 0)),
            ("MARC", "WERKS", "Plant", r["werks"] or "1100"),
            ("MARC", "BESKZ", "Procurement type", r["beskz"] or "E"),
            ("MVKE", "VKORG", "Sales org", r["vkorg"] or "1000"),
            ("KONP", "KBETR_MRP", "Maximum Retail Price", str(r["mrp"] or 0)),
            ("KONP", "KBETR_PR00", "Dealer Price", str(r["dlp"] or 0)),
            ("MBEW", "BKLAS", "Valuation class", r["bklas"] or "7920"),
            ("MBEW", "STPRS", "Standard price", str(r["stprs"] or 0)),
            ("MARC", "STEUC", "HSN code", r["steuc"] or ""),
        ]
        
        mappings += material_extras.sap_rows(db, matnr, r["meins"] or "EA")
        for table, field, label, val in mappings:
            writer.writerow([matnr, "", kind_label, table, field, label, val])
            
        # If generic, write variant sub-records
        if r["kind"] == "generic":
            v_rows = db.execute(text("SELECT * FROM sku_variants WHERE parent_matnr = :m"), {"m": matnr}).mappings().all()
            for v in v_rows:
                writer.writerow([v["variant_matnr"], matnr, "VARIANT (02)", "MARA", "ATTYP", "Article category", "02"])
                writer.writerow([v["variant_matnr"], matnr, "VARIANT (02)", "MAKT", "MAKTX", "Description", v["variant_title"]])
                writer.writerow([v["variant_matnr"], matnr, "VARIANT (02)", "MARA", "EAN11", "EAN / GTIN-13", v["ean"] or ""])
                writer.writerow([v["variant_matnr"], matnr, "VARIANT (02)", "KONP", "KBETR_MRP", "MRP Override", str(v["mrp"] or 0)])
                
    return output.getvalue()


# ===================================================================== #
# Taxonomy & Attributes Metadata
# ===================================================================== #
@router.get("/metadata/taxonomy")
def get_taxonomy_metadata(db: Session = Depends(get_db)):
    categories = db.execute(text("SELECT * FROM categories ORDER BY level, name")).mappings().all()
    attributes = db.execute(text("SELECT * FROM attributes ORDER BY name")).mappings().all()
    assignments = db.execute(text("SELECT * FROM class_assignments")).mappings().all()
    catalog_fields = db.execute(text("SELECT * FROM catalog_fields")).mappings().all()
    teams = db.execute(text("SELECT * FROM teams")).mappings().all()
    view_routing = db.execute(text("SELECT * FROM view_routing ORDER BY order_index")).mappings().all()
    
    return {
        "categories": [dict(c) for c in categories],
        "attributes": [
            {**dict(a), "allowed_values": json.loads(a["allowed_values"]) if a.get("allowed_values") else []}
            for a in attributes
        ],
        "assignments": [dict(ca) for ca in assignments],
        "catalog_fields": [dict(cf) for cf in catalog_fields],
        "teams": [dict(t) for t in teams],
        "view_routing": [dict(vr) for vr in view_routing]
    }

