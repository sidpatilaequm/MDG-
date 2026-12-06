"""
Material hierarchies and packing instructions: two extra steps of the material module.

Hierarchy: kept per channel or department, 4 to 5 named levels, with a tree of values. In SAP it is a
class; each level is a characteristic and each entry a characteristic value. A material is classified
down to the last entry of a branch.

Packing: Box -> Carton -> Pallet. Each level says how many of the level below go in, which packaging
material is used and what else is packed with it. A level left empty is skipped.
"""
import csv
import io
import json
import re
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db
from routers.portal_auth import PortalUser, require_admin, require_staff

router = APIRouter(prefix="/api/material-hierarchies", tags=["Material Hierarchies"])

MIN_LEVELS, MAX_LEVELS, MAX_NODES = 4, 5, 5000
PACK_LEVELS = [("Box", "BOX"), ("Carton", "CAR"), ("Pallet", "PAL")]

# The ten steps in order. New ones borrow the approval workflow of the team that owns them.
STEPS = [("basic", "Basic Data"), ("hierarchy", "Hierarchies"), ("content", "Catalog Content & Images"), ("purchasing", "Purchasing"),
         ("sales", "Sales"), ("plant", "Planning & Plant"), ("warehouse", "Warehouse"), ("packing", "Packing"),
         ("finance", "Finance & Costing"), ("tax", "Tax (GST)")]
NEW_STEPS = {"hierarchy": ("basic", "Master Data Lead"), "packing": ("warehouse", "Warehouse Lead")}  # step -> (step whose team owns it, assignee)

_SCHEMA_READY = False


def ensure_schema(db: Session) -> None:
    """Creates the tables and adds the two steps to the approval route, once. Safe to run again."""
    global _SCHEMA_READY
    if _SCHEMA_READY:
        return
    db.execute(text("""CREATE TABLE IF NOT EXISTS material_hierarchies (
        id INT AUTO_INCREMENT PRIMARY KEY, channel VARCHAR(30) NOT NULL, name VARCHAR(40) NOT NULL,
        sap_class VARCHAR(18) NOT NULL UNIQUE, class_type VARCHAR(3) NOT NULL DEFAULT '001', mandatory TINYINT(1) NOT NULL DEFAULT 0,
        levels JSON NOT NULL, nodes JSON NOT NULL, updated_by VARCHAR(255),
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY uq_channel_name (channel, name))"""))
    db.execute(text("""CREATE TABLE IF NOT EXISTS sku_hierarchies (
        matnr VARCHAR(20) NOT NULL, hierarchy_id INT NOT NULL, position INT NOT NULL DEFAULT 0, path JSON NOT NULL,
        PRIMARY KEY (matnr, hierarchy_id), KEY ix_hierarchy (hierarchy_id))"""))
    db.execute(text("CREATE TABLE IF NOT EXISTS sku_packing (matnr VARCHAR(20) PRIMARY KEY, levels JSON NOT NULL)"))
    db.commit()

    have = {r["view_id"]: r for r in db.execute(text("SELECT view_id, team_id, workflow_id FROM view_routing")).mappings().all()}
    if have and any(s not in have for s in NEW_STEPS):
        for step, (owner, _) in NEW_STEPS.items():
            if step not in have and owner in have:
                db.execute(text("INSERT INTO view_routing (view_id, view_name, team_id, order_index, workflow_id) VALUES (:v, :v, :t, 99, :w)"),
                           {"v": step, "t": have[owner]["team_id"], "w": have[owner]["workflow_id"]})
        for i, (step, label) in enumerate(STEPS, 1):
            db.execute(text("UPDATE view_routing SET order_index = :i, view_name = :n WHERE view_id = :v"), {"i": i, "n": f"{i}. {label}", "v": step})
    # Materials that exist already get the new steps too: open if the step before is finished, done if the material is already released.
    for step, (owner, assignee) in NEW_STEPS.items():
        db.execute(text("""
            INSERT INTO sku_view_status (matnr, view_id, status, assignee)
            SELECT s.matnr, :step, CASE WHEN s.status = 'Approved' THEN 'Done' WHEN o.status = 'Done' THEN 'To do' ELSE 'Not started' END, :a
            FROM skus s LEFT JOIN sku_view_status o ON o.matnr = s.matnr AND o.view_id = :owner
            WHERE NOT EXISTS (SELECT 1 FROM sku_view_status x WHERE x.matnr = s.matnr AND x.view_id = :step)"""),
                   {"step": step, "owner": owner, "a": assignee})
    db.commit()
    _SCHEMA_READY = True


def ready_db(db: Session = Depends(get_db)) -> Session:
    ensure_schema(db)
    return db


def fail(msg: str, code: int = 422):
    raise HTTPException(code, msg)


def _j(v):
    return json.loads(v) if isinstance(v, (str, bytes)) else v


def sap_name(v: Any, n: int) -> str:
    return re.sub(r"[^A-Z0-9]+", "_", str(v or "").upper()).strip("_")[:n]


# --------------------------------------------------------------------- hierarchies
def _load(db: Session) -> List[Dict[str, Any]]:
    out = []
    for r in db.execute(text("SELECT * FROM material_hierarchies ORDER BY channel, name")).mappings().all():
        out.append({"id": r["id"], "channel": r["channel"], "name": r["name"], "sap_class": r["sap_class"], "class_type": r["class_type"],
                    "mandatory": bool(r["mandatory"]), "levels": _j(r["levels"]), "nodes": _j(r["nodes"]), "updated_at": str(r["updated_at"])})
    return out


def path_nodes(h: Dict[str, Any], path: List[str]) -> List[Dict[str, Any]]:
    """The entries a material's path points at; stops at the first one that no longer exists."""
    out, nodes = [], h["nodes"]
    for nid in path or []:
        n = next((x for x in nodes if x["id"] == nid), None)
        if not n:
            break
        out.append(n)
        nodes = n.get("children") or []
    return out


def _clean_hierarchy(body: Dict[str, Any]) -> Dict[str, Any]:
    def txt(k, label, n):
        v = str(body.get(k) or "").strip()
        if not v:
            fail(f"{label} is required.")
        if len(v) > n:
            fail(f"{label} can have at most {n} characters.")
        return v

    h = {"channel": txt("channel", "Channel / department", 30), "name": txt("name", "Hierarchy name", 40),
         "sap_class": txt("sap_class", "SAP class", 18).upper(), "class_type": txt("class_type", "Class type", 3), "mandatory": bool(body.get("mandatory"))}
    if not re.fullmatch(r"[A-Z0-9_]{1,18}", h["sap_class"]):
        fail("SAP class can have letters, digits and underscores only.")
    if not re.fullmatch(r"\d{3}", h["class_type"]):
        fail("Class type has 3 digits, e.g. 001.")

    levels = body.get("levels") if isinstance(body.get("levels"), list) else []
    if not MIN_LEVELS <= len(levels) <= MAX_LEVELS:
        fail(f"A hierarchy needs {MIN_LEVELS} to {MAX_LEVELS} levels.")
    h["levels"], seen = [], set()
    for i, lv in enumerate(levels, 1):
        name = str((lv or {}).get("name") or "").strip()[:30]
        if not name:
            fail(f"Give level {i} a name.")
        charac = sap_name((lv or {}).get("charac"), 30) or sap_name(f"{h['sap_class']}_{name}", 30)
        if charac in seen:
            fail(f"Two levels use the SAP characteristic {charac}. Each level needs its own.")
        seen.add(charac)
        h["levels"].append({"name": name, "charac": charac})

    count, ids = 0, set()

    def clean(nodes, depth) -> List[Dict[str, Any]]:
        nonlocal count
        if nodes and depth >= len(h["levels"]):
            fail(f"This hierarchy has {len(h['levels'])} levels. Delete the deeper entries or raise the number of levels.")
        out, codes = [], set()
        for n in nodes or []:
            level, name = h["levels"][depth]["name"], str((n or {}).get("name") or "").strip()[:40]
            if not name:
                fail(f"A {level} entry has no name. Name it or delete it.")
            code, nid = sap_name(n.get("code"), 30) or sap_name(name, 30), str(n.get("id") or "")[:40]
            if not code:
                fail(f"Enter a SAP value for {name} (letters, digits or underscores).")
            if code in codes:
                fail(f"The SAP value {code} appears twice under the same parent.")
            if not nid or nid in ids:
                fail("The hierarchy could not be read. Reload the page and try again.")
            codes.add(code)
            ids.add(nid)
            count += 1
            if count > MAX_NODES:
                fail(f"A hierarchy can have at most {MAX_NODES} entries.")
            out.append({"id": nid, "name": name, "code": code, "children": clean(n.get("children"), depth + 1)})
        return out

    h["nodes"] = clean(body.get("nodes"), 0)
    if not h["nodes"]:
        fail(f"Add at least one {h['levels'][0]['name']} value.")
    return h


def _check_unique(db: Session, h: Dict[str, Any], hid: int = 0) -> None:
    if db.execute(text("SELECT 1 FROM material_hierarchies WHERE sap_class = :c AND id <> :id"), {"c": h["sap_class"], "id": hid}).first():
        fail(f"Another hierarchy already uses the SAP class {h['sap_class']}.", 409)
    if db.execute(text("SELECT 1 FROM material_hierarchies WHERE channel = :c AND name = :n AND id <> :id"), {"c": h["channel"], "n": h["name"], "id": hid}).first():
        fail(f"{h['channel']} already has a hierarchy with this name.", 409)


@router.get("")
def list_hierarchies(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    used = dict(db.execute(text("SELECT hierarchy_id, COUNT(*) FROM sku_hierarchies GROUP BY hierarchy_id")).all())
    return {"min_levels": MIN_LEVELS, "max_levels": MAX_LEVELS, "hierarchies": [{**h, "used_on": used.get(h["id"], 0)} for h in _load(db)]}


@router.post("", status_code=201)
def create_hierarchy(body: Dict[str, Any], db: Session = Depends(ready_db), user: PortalUser = Depends(require_admin)):
    h = _clean_hierarchy(body)
    _check_unique(db, h)
    res = db.execute(text("""INSERT INTO material_hierarchies (channel, name, sap_class, class_type, mandatory, levels, nodes, updated_by)
                             VALUES (:channel, :name, :sap_class, :class_type, :mandatory, :levels, :nodes, :u)"""),
                     {**h, "levels": json.dumps(h["levels"]), "nodes": json.dumps(h["nodes"]), "u": user.email})
    db.commit()
    return {"id": res.lastrowid}


@router.put("/{hid}")
def update_hierarchy(hid: int, body: Dict[str, Any], db: Session = Depends(ready_db), user: PortalUser = Depends(require_admin)):
    if not db.execute(text("SELECT id FROM material_hierarchies WHERE id = :id FOR UPDATE"), {"id": hid}).first():
        fail("Hierarchy not found.", 404)
    h = _clean_hierarchy(body)
    _check_unique(db, h, hid)
    for r in db.execute(text("SELECT matnr, path FROM sku_hierarchies WHERE hierarchy_id = :id"), {"id": hid}).mappings().all():
        path = _j(r["path"])
        if len(path_nodes(h, path)) != len(path):
            fail(f"An entry you removed is still used on material {r['matnr']}. Change that material first.", 409)
    db.execute(text("""UPDATE material_hierarchies SET channel = :channel, name = :name, sap_class = :sap_class, class_type = :class_type,
                       mandatory = :mandatory, levels = :levels, nodes = :nodes, updated_by = :u WHERE id = :id"""),
               {**h, "levels": json.dumps(h["levels"]), "nodes": json.dumps(h["nodes"]), "u": user.email, "id": hid})
    db.commit()
    return {"status": "success"}


@router.delete("/{hid}")
def delete_hierarchy(hid: int, db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    n = db.execute(text("SELECT COUNT(*) FROM sku_hierarchies WHERE hierarchy_id = :id"), {"id": hid}).scalar()
    if n:
        fail(f"This hierarchy is used on {n} material(s). Remove it there first.", 409)
    db.execute(text("DELETE FROM material_hierarchies WHERE id = :id"), {"id": hid})
    db.commit()
    return {"status": "success"}


@router.get("/export")
def export_hierarchies(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    """Classes, characteristics and allowed values, for creating the classification in SAP."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["CLASS_TYPE", "CLASS", "CLASS_DESCRIPTION", "LEVEL", "CHARACTERISTIC", "CHARACTERISTIC_DESCRIPTION", "VALUE", "VALUE_DESCRIPTION", "PARENT_VALUE"])
    for h in _load(db):
        def walk(nodes, depth, parent):
            for n in nodes:
                lv = h["levels"][depth]
                w.writerow([h["class_type"], h["sap_class"], f"{h['channel']} - {h['name']}", depth + 1, lv["charac"], lv["name"], n["code"], n["name"], parent])
                walk(n["children"], depth + 1, n["code"])
        walk(h["nodes"], 0, "")
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=material_hierarchies.csv"})


# --------------------------------------------------------------------- the two steps on a material (called from sku_studio)
def get_step_data(db: Session, matnr: str) -> Dict[str, Any]:
    rows = db.execute(text("SELECT hierarchy_id, path FROM sku_hierarchies WHERE matnr = :m ORDER BY position"), {"m": matnr}).mappings().all()
    pack = db.execute(text("SELECT levels FROM sku_packing WHERE matnr = :m"), {"m": matnr}).scalar()
    return {"hierarchy": {"assignments": [{"hierarchy_id": r["hierarchy_id"], "path": _j(r["path"])} for r in rows]},
            "packing": {"levels": _norm_pack(_j(pack) if pack else [])}}


def _norm_pack(levels: Any) -> List[Dict[str, Any]]:
    """Always exactly Box, Carton, Pallet, each with clean text values."""
    levels = levels if isinstance(levels, list) else []
    out = []
    for i, (name, uom) in enumerate(PACK_LEVELS):
        lv = levels[i] if i < len(levels) and isinstance(levels[i], dict) else {}
        s = lambda d, k, n: str(d.get(k) if d.get(k) is not None else "").strip()[:n]
        items = [{"component": s(x, "component", 40), "qty": s(x, "qty", 10), "unit": s(x, "unit", 3).upper()} for x in (lv.get("items") or [])[:50] if isinstance(x, dict)]
        out.append({"name": name, "uom": s(lv, "uom", 3).upper() or uom, "qty": s(lv, "qty", 7), "pack_material": s(lv, "pack_material", 18).upper(), "items": items})
    return out


def save_step(db: Session, matnr: str, vid: str, data: Dict[str, Any]) -> None:
    ensure_schema(db)
    if vid == "packing":
        db.execute(text("INSERT INTO sku_packing (matnr, levels) VALUES (:m, :l) ON DUPLICATE KEY UPDATE levels = VALUES(levels)"),
                   {"m": matnr, "l": json.dumps(_norm_pack(data.get("levels")))})
        return
    by_id, rows, seen = {h["id"]: h for h in _load(db)}, [], set()
    for a in data.get("assignments") or []:
        hid = a.get("hierarchy_id") if isinstance(a, dict) else None
        if not hid:
            continue  # an empty row the user has not filled in yet
        h = by_id.get(int(hid))
        if not h:
            fail("One of the hierarchies no longer exists. Reload the page.", 409)
        if h["id"] in seen:
            fail(f"{h['channel']} · {h['name']} is added twice.")
        seen.add(h["id"])
        path = [str(x) for x in (a.get("path") or []) if x]
        if len(path_nodes(h, path)) != len(path):
            fail(f"{h['channel']} · {h['name']} was changed meanwhile. Reload the page and choose again.", 409)
        rows.append({"m": matnr, "h": h["id"], "i": len(rows), "p": json.dumps(path)})
    db.execute(text("DELETE FROM sku_hierarchies WHERE matnr = :m"), {"m": matnr})
    if rows:
        db.execute(text("INSERT INTO sku_hierarchies (matnr, hierarchy_id, position, path) VALUES (:m, :h, :i, :p)"), rows)


def pack_used(lv: Dict[str, Any]) -> bool:
    return bool(lv["qty"] or lv["pack_material"] or lv["items"])


def pack_calc(levels: List[Dict[str, Any]], base_unit: str) -> List[Tuple[Dict[str, Any], str, int]]:
    """(level, unit it directly contains, how many base units that makes) for each level in use."""
    out, lower, base = [], base_unit, 1
    for lv in levels:
        if not pack_used(lv):
            continue
        qty = int(lv["qty"]) if re.fullmatch(r"[1-9]\d{0,6}", lv["qty"]) else 0
        base = base * qty
        out.append((lv, lower, base))
        lower = lv["uom"]
    return out


def validate_step(db: Session, matnr: str, vid: str) -> List[str]:
    ensure_schema(db)
    data, errors = get_step_data(db, matnr)[vid], []
    if vid == "hierarchy":
        hierarchies = _load(db)
        chosen = {a["hierarchy_id"]: a["path"] for a in data["assignments"]}
        for h in hierarchies:
            label = f"{h['channel']} · {h['name']}"
            if h["id"] not in chosen:
                if h["mandatory"]:
                    errors.append(f'Hierarchy "{label}" is required on every material')
                continue
            ns = path_nodes(h, chosen[h["id"]])
            if (ns[-1]["children"] if ns else h["nodes"]):
                errors.append(f"{label}: choose the {h['levels'][len(ns)]['name']}")
        return errors
    base = db.execute(text("SELECT meins FROM sku_basic WHERE matnr = :m"), {"m": matnr}).scalar() or "EA"
    units = {base}
    for lv in data["levels"]:
        if not pack_used(lv):
            continue
        n = lv["name"]
        if not re.fullmatch(r"[1-9]\d{0,6}", lv["qty"]):
            errors.append(f"{n}: enter how many go into one {n.lower()} (a whole number)")
        if not lv["pack_material"]:
            errors.append(f"{n}: enter the packaging material")
        if not re.fullmatch(r"[A-Z0-9]{1,3}", lv["uom"]):
            errors.append(f"{n}: enter the SAP unit, up to 3 letters or digits")
        elif lv["uom"] in units:
            errors.append(f"{n}: the unit {lv['uom']} is already used. Each level needs its own unit")
        units.add(lv["uom"])
        if any(not x["component"] or not re.fullmatch(r"\d+(\.\d{1,3})?", x["qty"]) or float(x["qty"]) <= 0 for x in lv["items"]):
            errors.append(f"{n}: each additional item needs a name or material number and a quantity")
    return errors


def sap_rows(db: Session, matnr: str, base_unit: str) -> List[Tuple[str, str, str, str]]:
    """Extra (table, field, label, value) lines for the SAP load file."""
    data, by_id, rows = get_step_data(db, matnr), {h["id"]: h for h in _load(db)}, []
    for a in data["hierarchy"]["assignments"]:
        h = by_id.get(a["hierarchy_id"])
        if not h:
            continue
        rows.append(("KLAH", "CLASS", f"Class (type {h['class_type']}) {h['channel']} - {h['name']}", h["sap_class"]))
        for lv, n in zip(h["levels"], path_nodes(h, a["path"])):
            rows.append(("AUSP", lv["charac"], f"{lv['name']}: {n['name']}", n["code"]))
    for lv, lower, total in pack_calc(data["packing"]["levels"], base_unit):
        u = lv["uom"]
        rows.append(("MARM", f"MEINH_{u}", f"Alternative unit: 1 {u} in {base_unit}", str(total)))
        rows.append(("PACKPO", f"TRGQTY_{u}", f"{lv['name']}: quantity of {lower} in one {u}", lv["qty"]))
        rows.append(("PACKPO", f"PACKMATNR_{u}", f"{lv['name']}: packaging material", lv["pack_material"]))
        for i, x in enumerate(lv["items"], 1):
            rows.append(("PACKPO", f"ITEM{i}_{u}", f"{lv['name']}: also packed, {x['qty']} {x['unit'] or base_unit}", x["component"]))
    return rows
