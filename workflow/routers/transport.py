"""
Transport: PIN code master, transporters, freight rates, truck availability and sales areas.

Administrators keep the masters and approve freight rates. Transporters sign in with a normal portal
login (a VENDOR user linked through transporters.user_id) and see only their own truck loads,
availability and rates. A rate counts only after an administrator approves it.

Nothing here talks to SAP: SAP vendor numbers are typed in, and the values go out with the customer
export and the freight rate CSV.
"""
import csv
import io
import json
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from routers.portal_auth import PortalUser, require_admin, require_staff, require_user

router = APIRouter(prefix="/api/transport", tags=["Transport"])

PIN_RE = re.compile(r"^[1-9]\d{5}$")
GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
BASES = ("Per trip", "Per tonne", "Per kg", "Per km")
BODIES = ("Closed body", "Open body", "Container", "Trailer", "Tempo / LCV")

# Fields a sales area fills in on a customer request: (payload section, column).
SALES_AREA_FIELDS = {
    "sales_org": "sales_area", "dist_channel": "sales_area", "division": "sales_area", "currency": "sales_area",
    "pricing_proc": "sales_area", "del_plant": "sales_area", "ship_cond": "sales_area", "inco1": "sales_area",
    "sales_pay_terms": "sales_area", "acct_assign": "sales_area",
    "company_code": "company_code", "recon_account": "company_code", "fin_pay_terms": "company_code",
    "tax_class": "tax",
}

_SCHEMA_READY = False


def ensure_schema(db: Session) -> None:
    """Creates this module's tables on first use (no separate migration step on this server)."""
    global _SCHEMA_READY
    if _SCHEMA_READY:
        return
    from routers.customer_master import ensure_extra_columns
    ensure_extra_columns(db)
    for ddl in (
        """CREATE TABLE IF NOT EXISTS transport_pins (
            pin VARCHAR(6) PRIMARY KEY, city VARCHAR(40) NOT NULL, district VARCHAR(40), region VARCHAR(2) NOT NULL,
            zone VARCHAR(10), lat DECIMAL(9,6), lng DECIMAL(9,6),
            updated_by VARCHAR(255), updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)""",
        """CREATE TABLE IF NOT EXISTS transporters (
            id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(40) NOT NULL, sap_vendor VARCHAR(10), gstin VARCHAR(15),
            contact_person VARCHAR(40), mobile VARCHAR(15), email VARCHAR(241) NOT NULL UNIQUE,
            portal_access TINYINT(1) NOT NULL DEFAULT 1, pin_ranges TEXT NOT NULL, priority INT NOT NULL DEFAULT 1,
            partner_function VARCHAR(2) NOT NULL DEFAULT 'SP', user_id BIGINT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)""",
        """CREATE TABLE IF NOT EXISTS transporter_loads (
            id INT AUTO_INCREMENT PRIMARY KEY, transporter_id INT NOT NULL, name VARCHAR(40) NOT NULL,
            body VARCHAR(20) NOT NULL, capacity_mt DECIMAL(7,2) NOT NULL, volume_cbm DECIMAL(7,2), length_ft DECIMAL(5,1),
            UNIQUE KEY uq_load (transporter_id, name),
            FOREIGN KEY (transporter_id) REFERENCES transporters(id) ON DELETE CASCADE)""",
        """CREATE TABLE IF NOT EXISTS transporter_availability (
            id INT AUTO_INCREMENT PRIMARY KEY, transporter_id INT NOT NULL, load_name VARCHAR(40) NOT NULL,
            truck_count INT NOT NULL, from_pin VARCHAR(6) NOT NULL, date_from DATE NOT NULL, date_to DATE NOT NULL,
            reg_nos VARCHAR(200),
            FOREIGN KEY (transporter_id) REFERENCES transporters(id) ON DELETE CASCADE)""",
        """CREATE TABLE IF NOT EXISTS freight_rates (
            id INT AUTO_INCREMENT PRIMARY KEY, transporter_id INT NOT NULL, pin_from VARCHAR(6) NOT NULL,
            pin_to VARCHAR(6) NOT NULL, truck_load VARCHAR(40) NOT NULL, basis VARCHAR(20) NOT NULL,
            rate DECIMAL(13,2) NOT NULL, currency VARCHAR(3) NOT NULL DEFAULT 'INR',
            valid_from DATE NOT NULL, valid_to DATE NOT NULL, approval VARCHAR(10) NOT NULL DEFAULT 'pending',
            reject_reason VARCHAR(200), decided_by VARCHAR(255), decided_at DATETIME,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY ix_rate_pin (pin_from),
            FOREIGN KEY (transporter_id) REFERENCES transporters(id) ON DELETE CASCADE)""",
        """CREATE TABLE IF NOT EXISTS sales_areas (
            id VARCHAR(20) PRIMARY KEY, label VARCHAR(120) NOT NULL, sort INT NOT NULL DEFAULT 0, data JSON NOT NULL)""",
    ):
        db.execute(text(ddl))
    # The one combination the customer form already used as its default. The rest must come from SAP (TVTA).
    if not db.execute(text("SELECT COUNT(*) FROM sales_areas")).scalar():
        db.execute(text("INSERT IGNORE INTO sales_areas (id, label, sort, data) VALUES (:id, :label, 0, :data)"), {
            "id": "1000/10/01", "label": "1000 / 10 / 01 · Domestic · Direct",
            "data": json.dumps({"sales_org": "1000", "dist_channel": "10", "division": "01", "currency": "INR",
                                "pricing_proc": "ZDOM01", "del_plant": "1001", "ship_cond": "01", "inco1": "FCA",
                                "sales_pay_terms": "NT30", "acct_assign": "01", "company_code": "1000",
                                "recon_account": "140000", "fin_pay_terms": "NT30", "tax_class": "1"})})
    db.commit()
    _SCHEMA_READY = True


def ready_db(db: Session = Depends(get_db)) -> Session:
    ensure_schema(db)
    return db


# --------------------------------------------------------------------- helpers
def fail(msg: str, code: int = 422):
    raise HTTPException(code, msg)


def _s(body: Dict[str, Any], key: str, label: str, max_len: int, required: bool = False, upper: bool = False) -> Optional[str]:
    v = str(body.get(key) if body.get(key) is not None else "").strip()
    if upper:
        v = v.upper()
    if not v:
        if required:
            fail(f"{label} is required.")
        return None
    if len(v) > max_len:
        fail(f"{label} can have at most {max_len} characters.")
    return v


def _pin(body: Dict[str, Any], key: str, label: str) -> str:
    v = str(body.get(key) or "").strip()
    if not PIN_RE.match(v):
        fail(f"{label} must be a 6-digit PIN code.")
    return v


def _num(body: Dict[str, Any], key: str, label: str, required: bool = True, lo=Decimal(0), hi=Decimal("99999999999")) -> Optional[Decimal]:
    raw = str(body.get(key) if body.get(key) is not None else "").strip()
    if not raw:
        if required:
            fail(f"{label} is required.")
        return None
    try:
        n = Decimal(raw)
    except InvalidOperation:
        fail(f"{label} must be a number.")
    if not n.is_finite() or n < lo or n > hi:
        fail(f"{label} must be between {lo} and {hi}.")
    return n


def _date(body: Dict[str, Any], key: str, label: str) -> date:
    try:
        return date.fromisoformat(str(body.get(key) or ""))
    except ValueError:
        fail(f"{label} must be a date.")


def parse_ranges(s: str) -> List[tuple]:
    out = []
    for part in str(s or "").split(","):
        if part.strip():
            a, _, b = part.partition("-")
            out.append((a.strip(), (b or a).strip()))
    return out


def _ranges(body: Dict[str, Any]) -> str:
    raw = str(body.get("pin_ranges") or "").strip()
    r = parse_ranges(raw)
    if not r or any(not PIN_RE.match(a) or not PIN_RE.match(b) or a > b for a, b in r):
        fail("PIN codes served must be 6-digit PIN codes or ranges like 400001-400104, separated by commas.")
    return ", ".join(a if a == b else f"{a}-{b}" for a, b in r)


def _out(row) -> Dict[str, Any]:
    d = dict(row)
    for k, v in d.items():
        if isinstance(v, Decimal):
            d[k] = float(v)
        elif isinstance(v, (date, datetime)):
            d[k] = v.isoformat()
    return d


def _rows(db: Session, sql: str, **p) -> List[Dict[str, Any]]:
    return [_out(r) for r in db.execute(text(sql), p).mappings().all()]


# --------------------------------------------------------------------- matching a customer's PIN
def transporters_for_pin(db: Session, pin: str) -> List[Dict[str, Any]]:
    """Transporters serving this PIN, best priority first, each with its approved rates valid today."""
    if not PIN_RE.match(pin or ""):
        return []
    serving = [t for t in _rows(db, "SELECT id, name, sap_vendor, priority, partner_function, pin_ranges FROM transporters ORDER BY priority, name")
               if any(a <= pin <= b for a, b in parse_ranges(t["pin_ranges"]))]
    if not serving:
        return []
    rates = _rows(db, """SELECT transporter_id, truck_load, basis, rate, currency, valid_to FROM freight_rates
                         WHERE approval = 'approved' AND pin_from <= :p AND pin_to >= :p
                           AND valid_from <= CURDATE() AND valid_to >= CURDATE() ORDER BY rate""", p=pin)
    for t in serving:
        t.pop("pin_ranges")
        t["rates"] = [{k: r[k] for k in ("truck_load", "basis", "rate", "currency", "valid_to")} for r in rates if r["transporter_id"] == t["id"]]
    return serving


def info_for_pin(db: Session, pin: str) -> Dict[str, Any]:
    row = db.execute(text("SELECT zone FROM transport_pins WHERE pin = :p"), {"p": pin}).mappings().first()
    return {"pin": pin, "transport_zone": (row["zone"] if row else None) or "", "transporters": transporters_for_pin(db, pin)}


def assign_to_customer(db: Session, request_id: int, pin: str) -> None:
    """Sets zone and first-choice transporter on a customer request whose PIN was just filled from a document."""
    ensure_schema(db)
    info = info_for_pin(db, pin)
    first = info["transporters"][0]["id"] if info["transporters"] else None
    db.execute(text("UPDATE customer_sales_area SET transport_zone = :z, transporter_id = :t WHERE request_id = :id"),
               {"z": info["transport_zone"] or None, "t": first, "id": request_id})


@router.get("/for-pin/{pin}")
def for_pin(pin: str, db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    if not PIN_RE.match(pin):
        fail("PIN must be 6 digits.", 400)
    return info_for_pin(db, pin)


# --------------------------------------------------------------------- PIN code master
@router.get("/pins")
def list_pins(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    rows = _rows(db, "SELECT * FROM transport_pins ORDER BY pin")
    transporters = [(t["name"], parse_ranges(t["pin_ranges"])) for t in _rows(db, "SELECT name, pin_ranges FROM transporters ORDER BY priority, name")]
    for r in rows:
        r["transporters"] = [n for n, rs in transporters if any(a <= r["pin"] <= b for a, b in rs)]
    return rows


@router.put("/pins/{pin}")
def save_pin(pin: str, body: Dict[str, Any], db: Session = Depends(ready_db), user: PortalUser = Depends(require_admin)):
    from routers.customer_master import GST_STATE_CODES
    _pin({"p": pin}, "p", "PIN code")
    region = _s(body, "region", "State", 2, True)
    if region not in GST_STATE_CODES:
        fail("Choose a state from the list.")
    lat, lng = _num(body, "lat", "Latitude", False, Decimal(-90), Decimal(90)), _num(body, "lng", "Longitude", False, Decimal(-180), Decimal(180))
    if (lat is None) != (lng is None):
        fail("Enter both latitude and longitude, or neither.")
    db.execute(text("""INSERT INTO transport_pins (pin, city, district, region, zone, lat, lng, updated_by)
                       VALUES (:pin, :city, :district, :region, :zone, :lat, :lng, :u)
                       ON DUPLICATE KEY UPDATE city = VALUES(city), district = VALUES(district), region = VALUES(region),
                         zone = VALUES(zone), lat = VALUES(lat), lng = VALUES(lng), updated_by = VALUES(updated_by)"""),
               {"pin": pin, "city": _s(body, "city", "City", 40, True), "district": _s(body, "district", "District", 40),
                "region": region, "zone": _s(body, "zone", "Transportation zone", 10, upper=True), "lat": lat, "lng": lng, "u": user.email})
    db.commit()
    return {"status": "success"}


@router.delete("/pins/{pin}")
def delete_pin(pin: str, db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    db.execute(text("DELETE FROM transport_pins WHERE pin = :p"), {"p": pin})
    db.commit()
    return {"status": "success"}


# --------------------------------------------------------------------- transporters
def _transporter_values(body: Dict[str, Any]) -> Dict[str, Any]:
    v = {
        "name": _s(body, "name", "Transporter name", 40, True), "sap_vendor": _s(body, "sap_vendor", "SAP vendor number", 10, upper=True),
        "gstin": _s(body, "gstin", "GSTIN", 15, upper=True), "contact_person": _s(body, "contact_person", "Contact person", 40),
        "mobile": _s(body, "mobile", "Mobile", 15), "email": (_s(body, "email", "Email", 241, True) or "").lower(),
        "portal_access": 1 if body.get("portal_access", True) else 0, "pin_ranges": _ranges(body),
        "priority": int(_num({"p": body.get("priority") or 1}, "p", "Priority", True, Decimal(1), Decimal(9))),
        "partner_function": _s({"p": body.get("partner_function") or "SP"}, "p", "Partner function", 2, True, True),
    }
    if not EMAIL_RE.match(v["email"]):
        fail("Enter a valid email address.")
    if v["gstin"] and not GSTIN_RE.match(v["gstin"]):
        fail("GSTIN must be 15 characters, e.g. 27ABCDE1234F1Z5.")
    if v["mobile"] and not re.fullmatch(r"\+?\d{10,14}", v["mobile"]):
        fail("Mobile must have 10 to 14 digits, no spaces.")
    return v


def _get_transporter(db: Session, tid: int):
    t = db.execute(text("SELECT * FROM transporters WHERE id = :id"), {"id": tid}).mappings().first()
    if not t:
        fail("Transporter not found.", 404)
    return t


@router.get("/transporters")
def list_transporters(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    rows = _rows(db, "SELECT * FROM transporters ORDER BY name")
    for r in rows:
        r["has_login"] = r.pop("user_id") is not None
        r["portal_access"] = bool(r["portal_access"])
    return rows


@router.post("/transporters", status_code=201)
def create_transporter(body: Dict[str, Any], db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    v = _transporter_values(body)
    try:
        res = db.execute(text(f"INSERT INTO transporters ({', '.join(v)}) VALUES ({', '.join(':' + k for k in v)})"), v)
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("Another transporter already uses this email.", 409)
    return {"id": res.lastrowid}


@router.put("/transporters/{tid}")
def update_transporter(tid: int, body: Dict[str, Any], db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    t, v = _get_transporter(db, tid), _transporter_values(body)
    try:
        db.execute(text(f"UPDATE transporters SET {', '.join(f'{k} = :{k}' for k in v)} WHERE id = :id"), {**v, "id": tid})
        if t["user_id"]:  # the login follows the transporter's email, name and access switch
            db.execute(text("UPDATE user_details SET email = :e, first_name = :n, is_active = :a, modified_date = NOW(6) WHERE user_id = :u"),
                       {"e": v["email"], "n": v["name"], "a": v["portal_access"], "u": t["user_id"]})
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("This email is already used by another transporter or portal user.", 409)
    return {"status": "success"}


@router.delete("/transporters/{tid}")
def delete_transporter(tid: int, db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    t = _get_transporter(db, tid)
    used = db.execute(text("SELECT COUNT(*) FROM customer_sales_area WHERE transporter_id = :id"), {"id": tid}).scalar()
    if used:
        fail(f"This transporter is assigned to {used} customer request(s). Assign another transporter there first.", 409)
    if t["user_id"]:  # keep the user row (other tables may point at it) but close the login
        db.execute(text("UPDATE user_details SET is_active = 0, modified_date = NOW(6) WHERE user_id = :u"), {"u": t["user_id"]})
    db.execute(text("DELETE FROM transporters WHERE id = :id"), {"id": tid})
    db.commit()
    return {"status": "success"}


@router.post("/transporters/{tid}/password")
def set_transporter_password(tid: int, body: Dict[str, Any], db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    """Creates the transporter's portal login, or changes its password."""
    t = _get_transporter(db, tid)
    pw = str(body.get("password") or "")
    if len(pw) < 10 or len(pw.encode()) > 72:
        fail("Use 10 to 72 characters.")
    if not t["portal_access"]:
        fail("Portal login is switched off for this transporter. Switch it on first.", 409)
    pw_hash = bcrypt.hashpw(pw.encode(), bcrypt.gensalt(10, prefix=b"2a")).decode()

    if t["user_id"]:
        db.execute(text("UPDATE user_details SET password = :p, is_active = 1, modified_date = NOW(6) WHERE user_id = :u"),
                   {"p": pw_hash, "u": t["user_id"]})
        db.commit()
        return {"status": "success", "created": False}

    # Never take over an account that belongs to someone else (staff, or a supplier with the same email).
    taken = db.execute(text("""SELECT (SELECT COUNT(*) FROM user_details WHERE LOWER(email) = :e)
                                    + (SELECT COUNT(*) FROM super_admin WHERE LOWER(email) = :e)"""), {"e": t["email"]}).scalar()
    if taken:
        fail(f"{t['email']} already has a portal account. Use a different email for this transporter.", 409)
    owner = db.execute(text("SELECT MIN(super_admin_id) FROM super_admin")).scalar()
    auth_id = db.execute(text("SELECT auth_id FROM `authorization` WHERE LOWER(auth_key) = 'vendor'")).scalar()
    if owner is None or auth_id is None:
        fail("The portal's vendor role is not set up on this server.", 500)
    uid = db.execute(text("""INSERT INTO user_details (email, password, first_name, user_type, is_active, super_admin_id, designation, created_date, modified_date)
                             VALUES (:e, :p, :n, 'VENDOR', 1, :o, 'Transporter', NOW(6), NOW(6))"""),
                     {"e": t["email"], "p": pw_hash, "n": t["name"], "o": owner}).lastrowid
    db.execute(text("INSERT INTO user_authentication (user_id, auth_key, is_active, created_date) VALUES (:u, :a, 1, NOW(6))"),
               {"u": uid, "a": str(auth_id)})
    db.execute(text("UPDATE transporters SET user_id = :u WHERE id = :id"), {"u": uid, "id": tid})
    db.commit()
    return {"status": "success", "created": True}


# --------------------------------------------------------------------- freight rates (admin side)
@router.get("/rates")
def list_rates(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    return _rows(db, """SELECT r.*, t.name AS transporter_name, t.sap_vendor FROM freight_rates r JOIN transporters t ON t.id = r.transporter_id
                        ORDER BY FIELD(r.approval, 'pending', 'approved', 'rejected'), r.created_at DESC""")


def _decide(db: Session, rid: int, approval: str, user: PortalUser, reason: Optional[str] = None):
    n = db.execute(text("""UPDATE freight_rates SET approval = :a, reject_reason = :r, decided_by = :u, decided_at = NOW()
                           WHERE id = :id AND approval = 'pending'"""), {"a": approval, "r": reason, "u": user.email, "id": rid}).rowcount
    db.commit()
    if not n:
        fail("This rate was already decided or withdrawn.", 409)
    return {"status": "success", "approval": approval}


@router.post("/rates/{rid}/approve")
def approve_rate(rid: int, db: Session = Depends(ready_db), user: PortalUser = Depends(require_admin)):
    return _decide(db, rid, "approved", user)


@router.post("/rates/{rid}/reject")
def reject_rate(rid: int, body: Dict[str, Any], db: Session = Depends(ready_db), user: PortalUser = Depends(require_admin)):
    return _decide(db, rid, "rejected", user, _s(body, "reason", "Reason", 200, True))


def _csv_safe(v) -> str:
    """Text typed by a transporter must not run as a formula when the file is opened in Excel."""
    s = "" if v is None else str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


@router.get("/rates/export")
def export_rates(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    """Approved rates, ready to be loaded into SAP as freight condition records."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["SAP_VENDOR", "TRANSPORTER", "PIN_FROM", "PIN_TO", "TRUCK_LOAD", "BASIS", "RATE", "CURRENCY", "VALID_FROM", "VALID_TO"])
    for r in _rows(db, """SELECT r.*, t.name AS tname, t.sap_vendor FROM freight_rates r JOIN transporters t ON t.id = r.transporter_id
                          WHERE r.approval = 'approved' ORDER BY t.name, r.pin_from"""):
        w.writerow([_csv_safe(r["sap_vendor"]), _csv_safe(r["tname"]), r["pin_from"], r["pin_to"], _csv_safe(r["truck_load"]), r["basis"],
                    f"{r['rate']:.2f}", r["currency"], r["valid_from"], r["valid_to"]])
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=approved_freight_rates.csv"})


@router.get("/availability")
def list_availability(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    return _rows(db, """SELECT a.*, t.name AS transporter_name, l.body, l.capacity_mt FROM transporter_availability a
                        JOIN transporters t ON t.id = a.transporter_id
                        LEFT JOIN transporter_loads l ON l.transporter_id = a.transporter_id AND l.name = a.load_name
                        WHERE a.date_to >= CURDATE() ORDER BY a.date_from, t.name""")


# --------------------------------------------------------------------- sales areas
def _sales_area_out(r) -> Dict[str, Any]:
    d = dict(r)
    d["data"] = json.loads(d["data"]) if isinstance(d["data"], (str, bytes)) else d["data"]
    return d


@router.get("/sales-areas")
def list_sales_areas(db: Session = Depends(ready_db), _: PortalUser = Depends(require_staff)):
    return [_sales_area_out(r) for r in db.execute(text("SELECT * FROM sales_areas ORDER BY sort, id")).mappings().all()]


@router.put("/sales-areas")
def save_sales_area(body: Dict[str, Any], db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    data = {k: str((body.get("data") or {}).get(k) or "").strip()[:20] for k in SALES_AREA_FIELDS}
    for k, label in (("sales_org", "Sales organisation"), ("dist_channel", "Distribution channel"), ("division", "Division")):
        if not data[k]:
            fail(f"{label} is required.")
    sid = f"{data['sales_org']}/{data['dist_channel']}/{data['division']}"
    db.execute(text("""INSERT INTO sales_areas (id, label, sort, data) VALUES (:id, :label, :sort, :data)
                       ON DUPLICATE KEY UPDATE label = VALUES(label), sort = VALUES(sort), data = VALUES(data)"""),
               {"id": sid, "label": _s(body, "label", "Name", 120, True),
                "sort": int(_num({"s": body.get("sort") or 0}, "s", "Order", True, Decimal(0), Decimal(999))), "data": json.dumps(data)})
    db.commit()
    return {"id": sid}


@router.delete("/sales-areas/{sid:path}")
def delete_sales_area(sid: str, db: Session = Depends(ready_db), _: PortalUser = Depends(require_admin)):
    db.execute(text("DELETE FROM sales_areas WHERE id = :id"), {"id": sid})
    db.commit()
    return {"status": "success"}


# --------------------------------------------------------------------- transporter portal
def current_transporter(db: Session = Depends(ready_db), user: PortalUser = Depends(require_user)) -> Dict[str, Any]:
    t = db.execute(text("SELECT id, name, email, sap_vendor FROM transporters WHERE user_id = :u AND portal_access = 1"),
                   {"u": user.user_id}).mappings().first() if user.user_id else None
    if not t:
        fail("This account is not a transporter.", 403)
    return dict(t)


@router.get("/me")
def me(db: Session = Depends(ready_db), user: PortalUser = Depends(require_user)):
    """Tells the portal whether to open the transporter screen for this login."""
    t = db.execute(text("SELECT id, name, email, sap_vendor FROM transporters WHERE user_id = :u"),
                   {"u": user.user_id}).mappings().first() if user.user_id else None
    return {"transporter": dict(t) if t else None}


def _load_names(db: Session, tid: int) -> set:
    return set(db.execute(text("SELECT name FROM transporter_loads WHERE transporter_id = :t"), {"t": tid}).scalars())


def _own_load(db: Session, tid: int, body: Dict[str, Any], key: str) -> str:
    name = str(body.get(key) or "")
    if name not in _load_names(db, tid):
        fail("Choose one of your truck loads.")
    return name


@router.get("/my/loads")
def my_loads(db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    return _rows(db, "SELECT * FROM transporter_loads WHERE transporter_id = :t ORDER BY name", t=t["id"])


@router.post("/my/loads", status_code=201)
def add_load(body: Dict[str, Any], db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    if body.get("body") not in BODIES:
        fail("Choose a body type.")
    try:
        db.execute(text("""INSERT INTO transporter_loads (transporter_id, name, body, capacity_mt, volume_cbm, length_ft)
                           VALUES (:t, :n, :b, :c, :v, :l)"""),
                   {"t": t["id"], "n": _s(body, "name", "Truck load name", 40, True), "b": body["body"],
                    "c": _num(body, "capacity_mt", "Capacity", True, Decimal("0.01"), Decimal(999)),
                    "v": _num(body, "volume_cbm", "Volume", False, Decimal(0), Decimal(9999)),
                    "l": _num(body, "length_ft", "Length", False, Decimal(0), Decimal(999))})
        db.commit()
    except IntegrityError:
        db.rollback()
        fail("You already have a truck load with this name.", 409)
    return {"status": "success"}


@router.delete("/my/loads/{row_id}")
def delete_load(row_id: int, db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    name = db.execute(text("SELECT name FROM transporter_loads WHERE id = :id AND transporter_id = :t"), {"id": row_id, "t": t["id"]}).scalar()
    if not name:
        fail("Not found.", 404)
    used = db.execute(text("""SELECT (SELECT COUNT(*) FROM transporter_availability WHERE transporter_id = :t AND load_name = :n)
                                   + (SELECT COUNT(*) FROM freight_rates WHERE transporter_id = :t AND truck_load = :n)"""), {"t": t["id"], "n": name}).scalar()
    if used:
        fail("This truck load is used in your availability or freight rates. Remove those entries first.", 409)
    db.execute(text("DELETE FROM transporter_loads WHERE id = :id AND transporter_id = :t"), {"id": row_id, "t": t["id"]})
    db.commit()
    return {"status": "success"}


@router.get("/my/availability")
def my_availability(db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    return _rows(db, "SELECT * FROM transporter_availability WHERE transporter_id = :t ORDER BY date_from", t=t["id"])


@router.post("/my/availability", status_code=201)
def add_availability(body: Dict[str, Any], db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    load, d1, d2 = _own_load(db, t["id"], body, "load_name"), _date(body, "date_from", "Available from"), _date(body, "date_to", "Available until")
    if d2 < d1:
        fail("Available until must not be before the start date.")
    if d2 < date.today():
        fail("Available until is in the past.")
    count = _num(body, "truck_count", "Trucks available", True, Decimal(1), Decimal(999))
    if count != int(count):
        fail("Trucks available must be a whole number.")
    db.execute(text("""INSERT INTO transporter_availability (transporter_id, load_name, truck_count, from_pin, date_from, date_to, reg_nos)
                       VALUES (:t, :l, :c, :p, :d1, :d2, :r)"""),
               {"t": t["id"], "l": load, "c": int(count), "p": _pin(body, "from_pin", "Base location PIN"), "d1": d1, "d2": d2,
                "r": _s(body, "reg_nos", "Registration numbers", 200)})
    db.commit()
    return {"status": "success"}


@router.delete("/my/availability/{row_id}")
def delete_availability(row_id: int, db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    if not db.execute(text("DELETE FROM transporter_availability WHERE id = :id AND transporter_id = :t"), {"id": row_id, "t": t["id"]}).rowcount:
        fail("Not found.", 404)
    db.commit()
    return {"status": "success"}


@router.get("/my/rates")
def my_rates(db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    return _rows(db, """SELECT id, pin_from, pin_to, truck_load, basis, rate, currency, valid_from, valid_to, approval, reject_reason
                        FROM freight_rates WHERE transporter_id = :t ORDER BY created_at DESC, id DESC""", t=t["id"])


@router.post("/my/rates", status_code=201)
def add_rate(body: Dict[str, Any], db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    """Always starts as pending; only an administrator can approve it."""
    p1, p2 = _pin(body, "pin_from", "Destination PIN from"), _pin(body, "pin_to", "Destination PIN to")
    if p2 < p1:
        fail("PIN to must not be lower than PIN from.")
    if body.get("basis") not in BASES:
        fail("Choose a rate basis.")
    d1, d2 = _date(body, "valid_from", "Valid from"), _date(body, "valid_to", "Valid until")
    if d2 < d1:
        fail("Valid until must not be before Valid from.")
    db.execute(text("""INSERT INTO freight_rates (transporter_id, pin_from, pin_to, truck_load, basis, rate, valid_from, valid_to)
                       VALUES (:t, :p1, :p2, :l, :b, :r, :d1, :d2)"""),
               {"t": t["id"], "p1": p1, "p2": p2, "l": _own_load(db, t["id"], body, "truck_load"), "b": body["basis"],
                "r": _num(body, "rate", "Rate", True, Decimal("0.01")), "d1": d1, "d2": d2})
    db.commit()
    return {"status": "success"}


@router.delete("/my/rates/{row_id}")
def withdraw_rate(row_id: int, db: Session = Depends(ready_db), t: Dict = Depends(current_transporter)):
    n = db.execute(text("DELETE FROM freight_rates WHERE id = :id AND transporter_id = :t AND approval <> 'approved'"), {"id": row_id, "t": t["id"]}).rowcount
    db.commit()
    if not n:
        fail("Not found, or already approved. Submit a new rate to change an approved price.", 409)
    return {"status": "success"}
