import csv
import gzip
import hashlib
import io
import json
import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from database import get_db
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse, Response
from pydantic import BaseModel
import pypdf
from sqlalchemy import text
from sqlalchemy.orm import Session

from routers import customer_qualification as qualification
from routers.portal_auth import PortalUser, require_staff, require_user


def _guard(request: Request, db: Session = Depends(get_db)) -> None:
    """Everything here needs a staff login, except the picklists (also used as the deploy health check)."""
    if request.url.path.rstrip("/").endswith("/customer-master/meta"):
        return
    require_staff(require_user(request, db))


router = APIRouter(prefix="/api/customer-master", tags=["Customer Master Request"], dependencies=[Depends(_guard)])


# ===================================================================== #
# PIN code lookup + area tier
# ===================================================================== #
# data/india_pincodes.json.gz: {pin: [district, gst_state_code, [localities]]}, built from India
# Post's All India Pincode Directory (data.gov.in). Loaded once, on first lookup.
_PIN_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "india_pincodes.json.gz")
_PIN_DATA: Optional[Dict[str, list]] = None

AREA_TIERS = ["Tier 1", "Tier 2", "Tier 3"]

# Tier 1: the 8 metros. Tier 2: the standard list of other large cities. Matched on the India Post
# district name; everything else is suggested as Tier 3. Only a suggestion: the user can change it.
_TIER1_DISTRICTS = {
    "MUMBAI", "MUMBAI SUBURBAN", "BENGALURU URBAN", "BANGALORE", "BENGALURU", "CHENNAI", "KOLKATA",
    "HYDERABAD", "MEDCHAL MALKAJGIRI", "RANGAREDDY", "PUNE", "AHMEDABAD",
}
_TIER2_DISTRICTS = {
    "AGRA", "AJMER", "ALIGARH", "AMRAVATI", "AMRITSAR", "ANAND", "AURANGABAD", "CHHATRAPATI SAMBHAJINAGAR",
    "BAREILLY", "BELAGAVI", "BELGAUM", "BHAVNAGAR", "BHOPAL", "KHORDHA", "BIKANER", "BILASPUR", "BOKARO",
    "CHANDIGARH", "COIMBATORE", "CUTTACK", "DEHRADUN", "DHANBAD", "DURG", "PASCHIM BARDHAMAN", "BARDHAMAN",
    "ERODE", "FARIDABAD", "FIROZABAD", "GHAZIABAD", "GORAKHPUR", "KALABURAGI", "GULBARGA", "GUNTUR",
    "GWALIOR", "GURUGRAM", "GURGAON", "KAMRUP METRO", "KAMRUP", "DHARWAD", "INDORE", "JABALPUR", "JAIPUR",
    "JALANDHAR", "JAMMU", "JAMNAGAR", "EAST SINGHBHUM", "JHANSI", "JODHPUR", "EAST GODAVARI", "KAKINADA",
    "KANNUR", "KANPUR NAGAR", "KANPUR", "KARNAL", "ERNAKULAM", "KOLHAPUR", "KOLLAM", "KOZHIKODE", "KURNOOL",
    "LUDHIANA", "LUCKNOW", "MADURAI", "MALAPPURAM", "MATHURA", "DAKSHINA KANNADA", "MEERUT", "MORADABAD",
    "MYSURU", "MYSORE", "NAGPUR", "NANDED", "NASHIK", "NELLORE", "SPSR NELLORE", "GAUTAM BUDDHA NAGAR",
    "PATNA", "PUDUCHERRY", "PONDICHERRY", "PRAYAGRAJ", "ALLAHABAD", "RAIPUR", "RAJKOT", "RANCHI", "RATLAM",
    "SALEM", "SANGLI", "SHIMLA", "SOLAPUR", "SRINAGAR", "SURAT", "THANE", "THANJAVUR", "THIRUVANANTHAPURAM",
    "THRISSUR", "TIRUCHIRAPPALLI", "TIRUNELVELI", "UJJAIN", "VIJAYAPURA", "BIJAPUR", "VADODARA", "VARANASI",
    "KRISHNA", "NTR", "VISAKHAPATNAM", "VELLORE", "WARANGAL", "HANUMAKONDA", "SAHIBZADA AJIT SINGH NAGAR",
    "PANCHKULA", "TIRUPATI", "CHITTOOR", "UDAIPUR", "KOTA", "HUBBALLI",
}
# District -> the city people actually write in an address.
_CITY_OVERRIDES = {
    "BENGALURU URBAN": "Bengaluru", "BANGALORE": "Bengaluru", "MUMBAI SUBURBAN": "Mumbai",
    "GAUTAM BUDDHA NAGAR": "Noida", "KAMRUP METRO": "Guwahati", "ERNAKULAM": "Kochi",
    "DAKSHINA KANNADA": "Mangaluru", "EAST SINGHBHUM": "Jamshedpur", "KHORDHA": "Bhubaneswar",
    "MEDCHAL MALKAJGIRI": "Hyderabad", "RANGAREDDY": "Hyderabad", "KANPUR NAGAR": "Kanpur",
    "SAHIBZADA AJIT SINGH NAGAR": "Mohali", "SPSR NELLORE": "Nellore", "NTR": "Vijayawada",
    "LEH LADAKH": "Leh",
}


def _pin_data() -> Dict[str, list]:
    global _PIN_DATA
    if _PIN_DATA is None:
        with gzip.open(_PIN_FILE, "rt", encoding="utf-8") as f:
            _PIN_DATA = json.load(f)
    return _PIN_DATA


def _city_for(district: str, state_code: str) -> str:
    d = (district or "").upper().strip()
    if state_code == "07":
        return "New Delhi" if d == "NEW DELHI" else "Delhi"
    if d in _CITY_OVERRIDES:
        return _CITY_OVERRIDES[d]
    return d.title()


def suggest_area_tier(district: str, state_code: str) -> str:
    d = (district or "").upper().strip()
    if state_code == "07" or d in _TIER1_DISTRICTS:
        return "Tier 1"
    if d in _TIER2_DISTRICTS:
        return "Tier 2"
    return "Tier 3"


# Columns added after the tables were first created, as (table, column, type).
_EXTRA_COLUMNS = [
    ("customer_requests", "area_tier", "VARCHAR(10)"), ("customer_requests", "contact_person", "VARCHAR(40)"),
    ("customer_requests", "tan", "VARCHAR(10)"), ("customer_requests", "bank_branch", "VARCHAR(40)"),
    ("customer_company_code", "credit_limit", "VARCHAR(18)"),
    ("customer_sales_area", "sales_area_id", "VARCHAR(20)"), ("customer_sales_area", "auth_group", "VARCHAR(4)"),
    ("customer_sales_area", "account_at_customer", "VARCHAR(12)"), ("customer_sales_area", "order_probability", "VARCHAR(3)"),
    ("customer_sales_area", "transport_zone", "VARCHAR(10)"), ("customer_sales_area", "transporter_id", "INT"),
]
_EXTRA_COLUMNS_READY = False


def ensure_extra_columns(db: Session) -> None:
    """Adds the columns above the first time they're needed (no separate migration step)."""
    global _EXTRA_COLUMNS_READY
    if _EXTRA_COLUMNS_READY:
        return
    have = {(r[0], r[1]) for r in db.execute(text(
        "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = DATABASE() "
        "AND table_name IN ('customer_requests', 'customer_company_code', 'customer_sales_area')")).all()}
    for table, column, kind in _EXTRA_COLUMNS:
        if (table, column) not in have:
            db.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {kind} NULL"))
    db.commit()
    _EXTRA_COLUMNS_READY = True


@router.get("/pincode/{pin}")
def lookup_pincode(pin: str, db: Session = Depends(get_db)):
    """District, city, state (GST code), localities, area tier, transportation zone and transporters for an Indian PIN."""
    pin = (pin or "").strip()
    if not re.fullmatch(r"[1-9]\d{5}", pin):
        raise HTTPException(status_code=400, detail="PIN must be 6 digits")
    from routers import transport
    transport.ensure_schema(db)
    own = db.execute(text("SELECT city, district, region FROM transport_pins WHERE pin = :p"), {"p": pin}).mappings().first()
    row = _pin_data().get(pin) or ((own["district"] or own["city"], own["region"], []) if own else None)
    if not row:
        raise HTTPException(status_code=404, detail="PIN code not found")
    district, state_code, localities = row
    if own:  # what we maintain ourselves wins over the India Post list
        district, state_code = own["district"] or district, own["region"]
    return {
        **transport.info_for_pin(db, pin),
        "district": district.title(),
        "city": own["city"] if own else _city_for(district, state_code),
        "region": state_code,
        "state": GST_STATE_CODES.get(state_code, ""),
        "country": "IN",
        "localities": localities,
        "suggested_tier": suggest_area_tier(district, state_code),
    }

UPLOAD_BASE = "/opt/workflow/uploads/customer_documents"
os.makedirs(UPLOAD_BASE, exist_ok=True)

# ===================================================================== #
# GST State Codes & Master Lookups
# ===================================================================== #
GST_STATE_CODES = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan",
    "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh",
    "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
    "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
    "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka",
    "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
    "34": "Puducherry", "35": "Andaman & Nicobar Islands", "36": "Telangana",
    "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory", "99": "Centre Jurisdiction"
}

MOD36_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


# ===================================================================== #
# Validation Algorithms (Modulo 36 GSTIN & Format Checks)
# ===================================================================== #
def compute_gstin_check_digit(gstin14: str) -> Optional[str]:
    """Official Modulo 36 check digit for first 14 characters of GSTIN."""
    if len(gstin14) != 14:
        return None
    factor = 1
    total_sum = 0
    for char in gstin14.upper():
        if char not in MOD36_CHARS:
            return None
        code_point = MOD36_CHARS.index(char)
        product = code_point * factor
        factor = 2 if factor == 1 else 1  # weights alternate 1, 2, 1, 2... starting with 1
        quotient = product // 36
        remainder = product % 36
        total_sum += quotient + remainder
    check_code = (36 - (total_sum % 36)) % 36
    return MOD36_CHARS[check_code]


def is_valid_gstin(gstin: Optional[str]) -> bool:
    if not gstin or len(gstin.strip()) != 15:
        return False
    g = gstin.strip().upper()
    pattern = r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$"
    if not re.match(pattern, g):
        return False
    state_code = g[:2]
    if state_code not in GST_STATE_CODES:
        return False
    expected_check = compute_gstin_check_digit(g[:14])
    return expected_check == g[14]


def is_valid_pan(pan: Optional[str]) -> bool:
    if not pan:
        return False
    return bool(re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]$", pan.strip().upper()))


def is_valid_pin(pin: Optional[str]) -> bool:
    if not pin:
        return False
    return bool(re.match(r"^[1-9][0-9]{5}$", pin.strip()))


def is_valid_ifsc(ifsc: Optional[str]) -> bool:
    if not ifsc:
        return False
    return bool(re.match(r"^[A-Z]{4}0[A-Z0-9]{6}$", ifsc.strip().upper()))


def is_valid_account(acct: Optional[str]) -> bool:
    if not acct:
        return False
    return bool(re.match(r"^[0-9]{9,18}$", acct.strip()))


# ===================================================================== #
# Validation Engine (Client & Server Parity)
# ===================================================================== #
def validate_request_data(req: Dict[str, Any], docs: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    issues: List[Dict[str, str]] = []

    # Tab 1: General Data
    if not req.get("bp_grouping"):
        issues.append({"tab": "1", "field": "bp_grouping", "message": "BP grouping is mandatory"})
    if not req.get("name1"):
        issues.append({"tab": "1", "field": "name1", "message": "Legal name (Name 1) is mandatory"})
    elif len(req.get("name1", "")) > 40:
        issues.append({"tab": "1", "field": "name1", "message": "Legal name (Name 1) exceeds 40 characters (use Name 2)"})
    if req.get("name2") and len(req.get("name2", "")) > 40:
        issues.append({"tab": "1", "field": "name2", "message": "Trade name (Name 2) exceeds 40 characters"})
    if not req.get("search_term"):
        issues.append({"tab": "1", "field": "search_term", "message": "Search term is mandatory"})
    if not req.get("street"):
        issues.append({"tab": "1", "field": "street", "message": "Street address is mandatory"})
    if not req.get("city"):
        issues.append({"tab": "1", "field": "city", "message": "City is mandatory"})
    if not req.get("postal_code"):
        issues.append({"tab": "1", "field": "postal_code", "message": "Postal code (PIN) is mandatory"})
    elif not is_valid_pin(req.get("postal_code")):
        issues.append({"tab": "1", "field": "postal_code", "message": "Postal code must be a valid 6-digit PIN"})
    if not req.get("region"):
        issues.append({"tab": "1", "field": "region", "message": "State / Region is mandatory"})

    # Tab 2: Tax & GST
    gst_reg_type = req.get("gst_reg_type") or ""
    if not gst_reg_type:
        issues.append({"tab": "2", "field": "gst_reg_type", "message": "GST registration type is mandatory"})
    if gst_reg_type != "UNREG":
        gstin = req.get("gstin")
        if not gstin:
            issues.append({"tab": "2", "field": "gstin", "message": "GSTIN is mandatory for registered customers"})
        elif not is_valid_gstin(gstin):
            issues.append({"tab": "2", "field": "gstin", "message": "Invalid GSTIN or Modulo 36 checksum mismatch"})
        elif req.get("region") and gstin[:2] != req.get("region"):
            issues.append({"tab": "2", "field": "gstin", "message": f"GSTIN state prefix ({gstin[:2]}) does not match region ({req.get('region')})"})

    pan = req.get("pan")
    if not pan:
        issues.append({"tab": "2", "field": "pan", "message": "PAN number is mandatory"})
    elif not is_valid_pan(pan):
        issues.append({"tab": "2", "field": "pan", "message": "Invalid PAN format (e.g. ABCDE1234F)"})
    elif req.get("gstin") and len(req.get("gstin", "")) >= 12:
        gst_pan = req.get("gstin")[2:12].upper()
        if pan.strip().upper() != gst_pan:
            issues.append({"tab": "2", "field": "pan", "message": f"PAN ({pan}) must match characters 3-12 of GSTIN ({gst_pan})"})

    if req.get("tan") and not re.fullmatch(r"[A-Z]{4}\d{5}[A-Z]", req["tan"]):
        issues.append({"tab": "2", "field": "tan", "message": "TAN must look like ABCD12345E"})

    # Tab 3: Finance (Company Code)
    comp = req.get("company_code_data") or {}
    if comp.get("credit_limit") and not re.fullmatch(r"\d{1,13}(\.\d{1,2})?", comp["credit_limit"]):
        issues.append({"tab": "3", "field": "credit_limit", "message": "Credit limit must be an amount, digits only"})
    if not comp.get("company_code"):
        issues.append({"tab": "3", "field": "company_code", "message": "Company code is mandatory"})
    if not comp.get("recon_account"):
        issues.append({"tab": "3", "field": "recon_account", "message": "Reconciliation account (KNB1-AKONT) is mandatory"})
    if not comp.get("fin_pay_terms"):
        issues.append({"tab": "3", "field": "fin_pay_terms", "message": "Payment terms (Finance) is mandatory"})

    # Tab 4: Sales Area
    sales = req.get("sales_area_data") or {}
    if not sales.get("sales_org"):
        issues.append({"tab": "4", "field": "sales_org", "message": "Sales Organisation (VKORG) is mandatory"})
    if not sales.get("dist_channel"):
        issues.append({"tab": "4", "field": "dist_channel", "message": "Distribution Channel is mandatory"})
    if not sales.get("division"):
        issues.append({"tab": "4", "field": "division", "message": "Division is mandatory"})
    if not sales.get("currency"):
        issues.append({"tab": "4", "field": "currency", "message": "Currency is mandatory"})
    if not sales.get("pricing_proc"):
        issues.append({"tab": "4", "field": "pricing_proc", "message": "Pricing procedure is mandatory"})
    if not sales.get("del_plant"):
        issues.append({"tab": "4", "field": "del_plant", "message": "Delivering plant is mandatory"})
    if not sales.get("ship_cond"):
        issues.append({"tab": "4", "field": "ship_cond", "message": "Shipping conditions is mandatory"})
    if not sales.get("inco1"):
        issues.append({"tab": "4", "field": "inco1", "message": "Incoterms (Part 1) is mandatory"})
    if not sales.get("sales_pay_terms"):
        issues.append({"tab": "4", "field": "sales_pay_terms", "message": "Payment terms (Sales) is mandatory"})
    if not sales.get("acct_assign"):
        issues.append({"tab": "4", "field": "acct_assign", "message": "Account assignment group is mandatory"})

    if sales.get("order_probability") and not re.fullmatch(r"100|\d{1,2}", sales["order_probability"]):
        issues.append({"tab": "4", "field": "order_probability", "message": "Order probability must be a whole number from 0 to 100"})

    # Tab 5: Bank & Supporting Documents
    if req.get("ifsc") and not is_valid_ifsc(req.get("ifsc")):
        issues.append({"tab": "5", "field": "ifsc", "message": "Invalid IFSC code format (e.g. SBIN0001234)"})
    if req.get("bank_acct") and not is_valid_account(req.get("bank_acct")):
        issues.append({"tab": "5", "field": "bank_acct", "message": "Bank account number must be 9-18 digits"})

    # Documents checks
    uploaded_doc_types = {d.get("doc_type") for d in docs}
    if "pan_cert" not in uploaded_doc_types:
        issues.append({"tab": "0", "field": "doc_pan_cert", "message": "PAN Card copy is required"})
    if "cheque" not in uploaded_doc_types:
        issues.append({"tab": "0", "field": "doc_cheque", "message": "Cancelled Cheque is required"})
    if gst_reg_type != "UNREG" and "gst_cert" not in uploaded_doc_types:
        issues.append({"tab": "0", "field": "doc_gst_cert", "message": "GST Certificate (REG-06) is required"})

    constitution = (req.get("constitution") or "").lower()
    name1 = (req.get("name1") or "").lower()
    if any(k in constitution or k in name1 for k in ["private limited", "ltd", "limited", "llp"]):
        if "inc_cert" not in uploaded_doc_types:
            issues.append({"tab": "0", "field": "doc_inc_cert", "message": "Certificate of Incorporation is required for Company / LLP"})

    if (req.get("udyam") or req.get("msme_type")) and "msme_cert" not in uploaded_doc_types:
        issues.append({"tab": "0", "field": "doc_msme_cert", "message": "MSME Certificate is required when Udyam is maintained"})

    # Tab 7: Qualification. Only the NDA and the contract are mandatory there.
    for d in qualification.DOCUMENTS:
        if d.get("mandatory") and d["code"] not in uploaded_doc_types:
            issues.append({"tab": "7", "field": f"doc_{d['code']}", "message": f"{d['name']} is required"})

    return issues


# ===================================================================== #
# API Endpoints
# ===================================================================== #
@router.get("/meta")
def get_metadata():
    """Single Source of Truth schema with SAP field keys, picklists, and tabs."""
    return {
        "tabs": [
            {"id": "1", "key": "general", "label": "General data", "sapRole": "BP Header"},
            {"id": "2", "key": "tax", "label": "Tax & GST", "sapRole": "KNVI Tax"},
            {"id": "3", "key": "finance", "label": "Finance (company code)", "sapRole": "FLCU00 (KNB1)"},
            {"id": "4", "key": "sales", "label": "Sales area", "sapRole": "FLCU01 (KNVV)"},
            {"id": "5", "key": "bank", "label": "Bank & documents", "sapRole": "Bank & KYC"},
            {"id": "7", "key": "qualification", "label": "Qualification", "sapRole": "Questionnaire, NDA & contract"},
            {"id": "6", "key": "review", "label": "Review & export", "sapRole": "Audit & Export"},
        ],
        "picklists": {
            "bp_categories": [
                {"code": "1", "name": "1 — Person"},
                {"code": "2", "name": "2 — Organisation"},
            ],
            "bp_groupings": [
                {"code": "DOM_CUST", "name": "DOM_CUST — Domestic Customers (Auto No)"},
                {"code": "EXP_CUST", "name": "EXP_CUST — Export Customers"},
                {"code": "ONE_TIME", "name": "ONE_TIME — One-Time Customers (CPD)"},
                {"code": "IC_CUST", "name": "IC_CUST — Intercompany Customers"},
            ],
            "titles": [
                {"code": "Company", "name": "Company"},
                {"code": "M/s", "name": "M/s"},
                {"code": "Mr.", "name": "Mr."},
                {"code": "Ms.", "name": "Ms."},
            ],
            "gst_reg_types": [
                {"code": "REG", "name": "Regular Taxpayer"},
                {"code": "COMP", "name": "Composition Dealer"},
                {"code": "SEZ", "name": "SEZ Unit / Developer"},
                {"code": "UNREG", "name": "Unregistered / Consumer"},
                {"code": "OVERSEAS", "name": "Overseas / Export Customer"},
            ],
            "states": [{"code": k, "name": f"{k} — {v}"} for k, v in GST_STATE_CODES.items()],
            "company_codes": [
                {"code": "1000", "name": "1000 — Aequm India Private Limited (Aerospace)"},
                {"code": "2000", "name": "2000 — Aequm Fasteners Private Limited"},
            ],
            "recon_accounts": [
                {"code": "140000", "name": "140000 — Trade Debtors Domestic"},
                {"code": "140100", "name": "140100 — Trade Debtors Export"},
                {"code": "140200", "name": "140200 — Intercompany Receivables"},
            ],
            "payment_terms": [
                {"code": "NT00", "name": "NT00 — Immediate Due Net"},
                {"code": "NT30", "name": "NT30 — Net 30 Days"},
                {"code": "NT45", "name": "NT45 — Net 45 Days"},
                {"code": "NT60", "name": "NT60 — Net 60 Days"},
                {"code": "NT90", "name": "NT90 — Net 90 Days"},
                {"code": "ADV", "name": "ADV — 100% Advance Payment"},
            ],
            "sales_orgs": [
                {"code": "1000", "name": "1000 — Domestic Aerospace Sales"},
                {"code": "1010", "name": "1010 — Export Commercial Sales"},
            ],
            "dist_channels": [
                {"code": "10", "name": "10 — Direct OEM / Tier-1"},
                {"code": "20", "name": "20 — Distributor / Aftermarket"},
                {"code": "30", "name": "30 — Institutional / Defense"},
            ],
            "divisions": [
                {"code": "00", "name": "00 — Cross-Division"},
                {"code": "01", "name": "01 — Machined Components"},
                {"code": "02", "name": "02 — Sheet Metal & Structures"},
            ],
            "pricing_procs": [
                {"code": "ZDOM01", "name": "ZDOM01 — Domestic GST Pricing"},
                {"code": "ZEXP01", "name": "ZEXP01 — Export Zero-Rated Pricing"},
            ],
            "delivering_plants": [
                {"code": "1001", "name": "1001 — Bangalore Aerospace Plant"},
                {"code": "1002", "name": "1002 — Belagavi Fasteners Plant"},
            ],
            "shipping_conditions": [
                {"code": "01", "name": "01 — Standard Road Transport"},
                {"code": "02", "name": "02 — Express Courier / Air"},
                {"code": "03", "name": "03 — Customer Self-Pickup (Ex-Works)"},
            ],
            "incoterms": [
                {"code": "EXW", "name": "EXW — Ex Works"},
                {"code": "FCA", "name": "FCA — Free Carrier"},
                {"code": "FOB", "name": "FOB — Free On Board"},
                {"code": "CIF", "name": "CIF — Cost, Insurance & Freight"},
                {"code": "DAP", "name": "DAP — Delivered At Place"},
                {"code": "DDP", "name": "DDP — Delivered Duty Paid"},
            ],
            "account_assignment_groups": [
                {"code": "01", "name": "01 — Domestic Revenues"},
                {"code": "02", "name": "02 — Foreign / Export Revenues"},
            ],
            "currencies": [
                {"code": "INR", "name": "INR — Indian Rupee"},
                {"code": "USD", "name": "USD — US Dollar"},
                {"code": "EUR", "name": "EUR — Euro"},
                {"code": "GBP", "name": "GBP — British Pound"},
            ],
        },
        "document_types": [
            {"code": "gst_cert", "name": "GST Certificate (REG-06)", "mandatory": True, "formats": "PDF, PNG, JPG"},
            {"code": "pan_cert", "name": "PAN Card Copy", "mandatory": True, "formats": "PDF, PNG, JPG"},
            {"code": "inc_cert", "name": "Certificate of Incorporation / Partnership Deed", "mandatory": False, "formats": "PDF, PNG, JPG"},
            {"code": "cheque", "name": "Cancelled Cheque / Bank Statement", "mandatory": True, "formats": "PDF, PNG, JPG"},
            {"code": "msme_cert", "name": "MSME Udyam Certificate", "mandatory": False, "formats": "PDF, PNG, JPG"},
        ],
        "qualification": qualification.definition(),
    }


@router.get("/requests")
def list_customer_requests(
    q: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """List customer requests with search and status filters."""
    # APPLYING: a customer is still filling in the public form. Not ours to look at until it is submitted.
    sql = "SELECT * FROM customer_requests WHERE status <> 'APPLYING'"
    params: Dict[str, Any] = {}
    if status and status.upper() != "ALL":
        sql += " AND status = :status"
        params["status"] = status.upper()
    if q and q.strip():
        sql += " AND (request_no LIKE :q OR name1 LIKE :q OR gstin LIKE :q OR city LIKE :q)"
        params["q"] = f"%{q.strip()}%"
    sql += " ORDER BY id DESC"

    rows = db.execute(text(sql), params).mappings().all()
    results = []
    for r in rows:
        results.append(dict(r))
    return results


@router.post("/requests")
def create_customer_request(db: Session = Depends(get_db)):
    """Create a new draft Customer Master Request (CMR-YYYY-000001)."""
    out = new_request(db, "DRAFT", "Master Data Admin")
    db.commit()
    return out


def new_request(db: Session, status: str, created_by: str) -> Dict[str, Any]:
    """A request with our usual defaults. The caller commits."""
    current_year = datetime.now().year
    prefix = f"CMR-{current_year}-"

    # Find highest sequence
    last = db.execute(
        text("SELECT request_no FROM customer_requests WHERE request_no LIKE :prefix ORDER BY id DESC LIMIT 1"),
        {"prefix": f"{prefix}%"}
    ).scalar()

    if last and last.startswith(prefix):
        try:
            seq = int(last[len(prefix):]) + 1
        except ValueError:
            seq = 1
    else:
        seq = 1

    req_no = f"{prefix}{str(seq).zfill(6)}"

    # Insert header
    insert_sql = text("""
        INSERT INTO customer_requests (
            request_no, status, bp_grouping, bp_category, title,
            language, country, region, created_by
        ) VALUES (
            :req_no, :status, 'DOM_CUST', '2', 'Company',
            'EN', 'IN', '29', :by
        )
    """)
    res = db.execute(insert_sql, {"req_no": req_no, "status": status, "by": created_by})
    req_id = res.lastrowid

    # Create default child company code row
    db.execute(text("""
        INSERT INTO customer_company_code (request_id, company_code, recon_account, fin_pay_terms, sort_key, pay_methods)
        VALUES (:req_id, '1000', '140000', 'NT30', '009', 'E')
    """), {"req_id": req_id})

    # Create default sales area row
    db.execute(text("""
        INSERT INTO customer_sales_area (
            request_id, sales_org, dist_channel, division, currency,
            pricing_proc, del_plant, ship_cond, inco1, inco2, sales_pay_terms, acct_assign
        ) VALUES (
            :req_id, '1000', '10', '01', 'INR',
            'ZDOM01', '1001', '01', 'FCA', 'Bangalore Airport', 'NT30', '01'
        )
    """), {"req_id": req_id})

    # Create default tax classifications
    for cat in ["JOCG", "JOSG", "JOIG", "JOUG"]:
        db.execute(text("""
            INSERT INTO customer_tax_classification (request_id, country, tax_category, tax_class)
            VALUES (:req_id, 'IN', :cat, '1')
        """), {"req_id": req_id, "cat": cat})

    # Audit log
    db.execute(text("""
        INSERT INTO customer_request_audit (request_id, action, detail, actor)
        VALUES (:req_id, 'CREATED', :detail, :by)
    """), {"req_id": req_id, "detail": json.dumps({"request_no": req_no}), "by": created_by})
    return {"id": req_id, "request_no": req_no, "status": status}


def application_of(db: Session, id: int) -> Optional[Dict[str, Any]]:
    """The online application behind a request, or None when our own staff created it."""
    qualification.ensure_schema(db)
    row = db.execute(text("SELECT request_id, submitted_at, answers, workflow_request_id, decided_at, decided_by, reason "
                          "FROM customer_applications WHERE request_id = :id"), {"id": id}).mappings().first()
    return dict(row) if row else None


def _require_editable(db: Session, id: int, extra: tuple = ()) -> str:
    """DRAFT and REJECTED can be edited. An online application only while it is under review: once decided, the customer has been told."""
    status = db.execute(text("SELECT status FROM customer_requests WHERE id = :id"), {"id": id}).scalar()
    if status is None:
        raise HTTPException(status_code=404, detail="Customer request not found")
    allowed = ("REVIEW",) if application_of(db, id) else ("DRAFT", "REJECTED") + extra
    if status not in allowed:
        raise HTTPException(status_code=400, detail=f"Cannot edit request in {status} status")
    return status


@router.get("/requests/{id}")
def get_customer_request(id: int, db: Session = Depends(get_db)):
    """Load a customer request with full child records, documents, and live validation issues."""
    ensure_extra_columns(db)
    req_row = db.execute(text("SELECT * FROM customer_requests WHERE id = :id"), {"id": id}).mappings().first()
    if not req_row:
        raise HTTPException(status_code=404, detail="Customer request not found")

    req_data = dict(req_row)

    # Child company code
    comp_row = db.execute(text("SELECT * FROM customer_company_code WHERE request_id = :id"), {"id": id}).mappings().first()
    req_data["company_code_data"] = dict(comp_row) if comp_row else {}
    # Older requests showed E without saving it. Empty text means someone cleared it on purpose.
    if req_data["company_code_data"].get("pay_methods") is None:
        req_data["company_code_data"]["pay_methods"] = "E"

    # Child sales area
    sales_row = db.execute(text("SELECT * FROM customer_sales_area WHERE request_id = :id"), {"id": id}).mappings().first()
    req_data["sales_area_data"] = dict(sales_row) if sales_row else {}

    # Child tax classifications
    tax_rows = db.execute(text("SELECT * FROM customer_tax_classification WHERE request_id = :id"), {"id": id}).mappings().all()
    req_data["tax_classifications"] = [dict(t) for t in tax_rows]

    # Child documents
    doc_rows = db.execute(text("SELECT * FROM customer_documents WHERE request_id = :id"), {"id": id}).mappings().all()
    docs_out = []
    for d in doc_rows:
        dd = dict(d)
        for col in ("ocr_json", "verify_json"):
            if dd.get(col):
                try:
                    dd[col.replace("_json", "")] = json.loads(dd[col])
                except Exception:
                    pass
            dd.pop(col, None)
        docs_out.append(dd)
    req_data["documents"] = docs_out

    # Compute validation issues
    issues = validate_request_data(req_data, req_data["documents"])
    req_data["validation_issues"] = issues

    app = application_of(db, id)
    if app:
        app["answers"] = json.loads(app["answers"]) if isinstance(app["answers"], (str, bytes)) else app["answers"]
        # Same GSTIN or PAN on another request: most likely already a customer of ours.
        app["duplicates"] = [dict(r) for r in db.execute(text(
            "SELECT id, request_no, name1, status FROM customer_requests WHERE id <> :id AND status <> 'APPLYING' "
            "AND ((:g <> '' AND gstin = :g) OR (:p <> '' AND pan = :p)) ORDER BY id DESC LIMIT 10"),
            {"id": id, "g": req_data.get("gstin") or "", "p": req_data.get("pan") or ""}).mappings()]
    req_data["application"] = app

    # Compute issue counts per tab
    req_data["qualification"] = qualification.load(db, id)
    tab_counts = {"0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, "7": 0}
    for iss in issues:
        t = iss.get("tab")
        if t in tab_counts:
            tab_counts[t] += 1
    req_data["tab_issue_counts"] = tab_counts

    return req_data


class UpdateCustomerRequestPayload(BaseModel):
    general: Optional[Dict[str, Any]] = None
    company_code: Optional[Dict[str, Any]] = None
    sales_area: Optional[Dict[str, Any]] = None
    tax_classifications: Optional[List[Dict[str, Any]]] = None


@router.put("/requests/{id}")
def autosave_customer_request(
    id: int,
    payload: UpdateCustomerRequestPayload,
    db: Session = Depends(get_db)
):
    """Autosave endpoint (debounced 700ms in frontend). Only editable if status is DRAFT or REJECTED."""
    ensure_extra_columns(db)
    _require_editable(db, id)

    # Update general fields
    if payload.general:
        set_clauses = []
        params: Dict[str, Any] = {"id": id}
        allowed_fields = [
            "bp_grouping", "bp_category", "title", "name1", "name2", "search_term",
            "language", "house_no", "street", "street2", "district", "city",
            "postal_code", "country", "region", "area_tier", "contact_person", "phone", "mobile", "email",
            "gstin", "pan", "gst_reg_type", "gst_status", "gst_reg_date",
            "constitution", "cin", "udyam", "msme_type", "tan",
            "bank_country", "ifsc", "bank_acct", "acct_holder", "bank_name", "bank_branch"
        ]
        for field in allowed_fields:
            if field in payload.general:
                set_clauses.append(f"{field} = :{field}")
                params[field] = payload.general[field]
        if set_clauses:
            update_sql = f"UPDATE customer_requests SET {', '.join(set_clauses)}, updated_at = NOW() WHERE id = :id"
            db.execute(text(update_sql), params)

    # Update company code
    if payload.company_code:
        comp_fields = [
            "company_code", "recon_account", "sort_key", "fin_pay_terms", "pay_methods",
            "tol_group", "dunning", "cash_group", "pay_history", "wht_type", "wht_code", "wht_liable", "credit_limit"
        ]
        comp_clauses = []
        comp_params: Dict[str, Any] = {"id": id}
        for field in comp_fields:
            if field in payload.company_code:
                comp_clauses.append(f"{field} = :{field}")
                comp_params[field] = payload.company_code[field]
        if comp_clauses:
            check_comp = db.execute(text("SELECT id FROM customer_company_code WHERE request_id = :id"), {"id": id}).scalar()
            if check_comp:
                db.execute(text(f"UPDATE customer_company_code SET {', '.join(comp_clauses)} WHERE request_id = :id"), comp_params)
            else:
                cols = list(payload.company_code.keys())
                placeholders = [f":{c}" for c in cols]
                comp_params.update(payload.company_code)
                db.execute(text(f"INSERT INTO customer_company_code (request_id, {', '.join(cols)}) VALUES (:id, {', '.join(placeholders)})"), comp_params)

    # Update sales area
    if payload.sales_area:
        sales_fields = [
            "sales_org", "dist_channel", "division", "sales_district", "sales_office",
            "sales_group", "cust_group", "currency", "pricing_proc", "price_group",
            "price_list", "stat_group", "kvgr1", "kvgr2", "kvgr3", "kvgr4", "kvgr5",
            "ship_cond", "del_plant", "del_priority", "order_comb", "inco1", "inco2",
            "sales_pay_terms", "acct_assign", "sales_area_id", "auth_group", "account_at_customer",
            "order_probability", "transport_zone", "transporter_id"
        ]
        sales_clauses = []
        sales_params: Dict[str, Any] = {"id": id}
        for field in sales_fields:
            if field in payload.sales_area:
                sales_clauses.append(f"{field} = :{field}")
                sales_params[field] = payload.sales_area[field]
        if sales_clauses:
            check_sales = db.execute(text("SELECT id FROM customer_sales_area WHERE request_id = :id"), {"id": id}).scalar()
            if check_sales:
                db.execute(text(f"UPDATE customer_sales_area SET {', '.join(sales_clauses)} WHERE request_id = :id"), sales_params)
            else:
                cols = list(payload.sales_area.keys())
                placeholders = [f":{c}" for c in cols]
                sales_params.update(payload.sales_area)
                db.execute(text(f"INSERT INTO customer_sales_area (request_id, {', '.join(cols)}) VALUES (:id, {', '.join(placeholders)})"), sales_params)

    # Update tax classifications
    if payload.tax_classifications is not None:
        db.execute(text("DELETE FROM customer_tax_classification WHERE request_id = :id"), {"id": id})
        for item in payload.tax_classifications:
            db.execute(text("""
                INSERT INTO customer_tax_classification (request_id, country, tax_category, tax_class)
                VALUES (:id, :country, :tax_category, :tax_class)
            """), {
                "id": id,
                "country": item.get("country", "IN"),
                "tax_category": item.get("tax_category"),
                "tax_class": item.get("tax_class", "1")
            })

    db.commit()
    return {"status": "success", "message": "Autosaved successfully"}


@router.put("/requests/{id}/qualification")
def save_qualification(id: int, patch: Dict[str, Any], db: Session = Depends(get_db), user: PortalUser = Depends(require_staff)):
    """Saves the changed answers and scores. Stays open while the request is under review, so finance can add its part."""
    _require_editable(db, id, extra=("SUBMITTED",))
    return qualification.save(db, id, patch, user.email)


class BatchDeleteRequestsPayload(BaseModel):
    ids: List[int]
    force: bool = False


def _close_approval(db: Session, id: int) -> None:
    """A deleted online application must not stay behind as something to approve."""
    app = application_of(db, id)
    if app and app["workflow_request_id"]:
        db.execute(text("UPDATE workflow_requests SET status = 'cancelled', resolved_at = NOW() WHERE id = :w AND status = 'pending'"), {"w": app["workflow_request_id"]})


@router.delete("/requests/{id}")
def delete_customer_request(id: int, force: bool = Query(False), db: Session = Depends(get_db)):
    """Delete customer request and remove files from disk."""
    req_row = db.execute(text("SELECT status, request_no FROM customer_requests WHERE id = :id"), {"id": id}).first()
    if not req_row:
        raise HTTPException(status_code=404, detail="Customer request not found")
    if req_row[0] not in ("DRAFT", "REJECTED") and not force:
        raise HTTPException(status_code=400, detail="Cannot delete submitted or approved request without force confirmation")

    # Remove files
    docs = db.execute(text("SELECT storage_path FROM customer_documents WHERE request_id = :id"), {"id": id}).fetchall()
    for d in docs:
        path = d[0]
        if path and os.path.exists(path):
            try:
                os.remove(path)
            except Exception:
                pass

    _close_approval(db, id)
    db.execute(text("DELETE FROM customer_requests WHERE id = :id"), {"id": id})
    db.commit()
    req_num = req_row[1] or str(id)
    return {"status": "success", "message": f"Customer request {req_num} deleted successfully"}


@router.post("/requests/batch-delete")
def batch_delete_customer_requests(payload: BatchDeleteRequestsPayload, db: Session = Depends(get_db)):
    """Batch delete multiple customer requests."""
    deleted_numbers = []
    for rid in payload.ids:
        req_row = db.execute(text("SELECT status, request_no FROM customer_requests WHERE id = :id"), {"id": rid}).first()
        if not req_row:
            continue
        if req_row[0] not in ("DRAFT", "REJECTED") and not payload.force:
            continue

        docs = db.execute(text("SELECT storage_path FROM customer_documents WHERE request_id = :id"), {"id": rid}).fetchall()
        for d in docs:
            path = d[0]
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except Exception:
                    pass

        _close_approval(db, rid)
        db.execute(text("DELETE FROM customer_requests WHERE id = :id"), {"id": rid})
        deleted_numbers.append(req_row[1] or str(rid))

    db.commit()
    return {
        "status": "success",
        "deleted_count": len(deleted_numbers),
        "deleted_requests": deleted_numbers,
        "message": f"Successfully deleted {len(deleted_numbers)} request(s)"
    }


@router.post("/requests/{id}/submit")
def submit_customer_request(id: int, db: Session = Depends(get_db)):
    """Validate all rules; return 422 with issues if invalid, or set status SUBMITTED."""
    if application_of(db, id):
        raise HTTPException(status_code=400, detail="The customer has already submitted this application. Approve or reject it.")
    req_data = get_customer_request(id, db)
    issues = req_data.get("validation_issues") or []
    if issues:
        raise HTTPException(
            status_code=422,
            detail={"message": f"Cannot submit request: {len(issues)} validation issues must be resolved.", "issues": issues}
        )

    db.execute(text("""
        UPDATE customer_requests
        SET status = 'SUBMITTED', submitted_at = NOW(), updated_at = NOW()
        WHERE id = :id
    """), {"id": id})

    db.execute(text("""
        INSERT INTO customer_request_audit (request_id, action, detail, actor)
        VALUES (:id, 'SUBMITTED', :detail, 'Requester')
    """), {"id": id, "detail": json.dumps({"submitted_at": datetime.now().isoformat()})})

    db.commit()
    return {"status": "success", "message": "Request submitted successfully for Master Data review"}


class StatusUpdatePayload(BaseModel):
    status: str  # APPROVED, REJECTED, CREATED_IN_SAP
    sap_bp_number: Optional[str] = None
    reason: Optional[str] = None


@router.post("/requests/{id}/status")
def update_customer_request_status(
    id: int,
    payload: StatusUpdatePayload,
    db: Session = Depends(get_db)
):
    """Set status (APPROVED, REJECTED, CREATED_IN_SAP with SAP BP number)."""
    valid_statuses = ("DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CREATED_IN_SAP")
    st = payload.status.upper()
    if st not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status: {payload.status}")
    if application_of(db, id):
        cur = db.execute(text("SELECT status FROM customer_requests WHERE id = :id"), {"id": id}).scalar()
        if not (st == "CREATED_IN_SAP" and cur in ("APPROVED", "CREATED_IN_SAP") and payload.sap_bp_number):
            raise HTTPException(status_code=400, detail="Online applications are approved or rejected by the customer approvers.")

    params: Dict[str, Any] = {"id": id, "status": st, "sap_bp": payload.sap_bp_number}
    db.execute(text("""
        UPDATE customer_requests
        SET status = :status,
            sap_bp_number = COALESCE(:sap_bp, sap_bp_number),
            updated_at = NOW()
        WHERE id = :id
    """), params)

    db.execute(text("""
        INSERT INTO customer_request_audit (request_id, action, detail, actor)
        VALUES (:id, :status, :detail, 'Master Data Approver')
    """), {"id": id, "status": st, "detail": json.dumps(payload.dict())})

    db.commit()
    return {"status": "success", "new_status": st}


# ===================================================================== #
# GST Portal Smart File Ingestion
# ===================================================================== #
@router.post("/gst/parse")
async def parse_gst_portal_file(file: UploadFile = File(...)):
    """
    Upload GSTIN search JSON, taxpayer Excel/CSV, or REG-06 PDF.
    Auto-extracts legal name, trade name, address components, PIN, state, status, constitution.
    Intelligently splits legal name > 40 chars into name1 and name2.
    """
    content = await file.read()
    filename = (file.filename or "").lower()

    extracted: Dict[str, Any] = {}

    if filename.endswith(".json"):
        try:
            data = json.loads(content.decode("utf-8"))
            # Handles standard GST portal API response structure
            legal_name = data.get("lgnm") or data.get("legal_name") or data.get("trade_name") or ""
            trade_name = data.get("tradeNam") or data.get("trade_name") or ""
            gstin = data.get("gstin") or data.get("gstinId") or ""
            status = data.get("sts") or data.get("status") or "Active"
            reg_date = data.get("rgdt") or data.get("reg_date") or ""
            constitution = data.get("ctb") or data.get("constitution") or ""

            # Address components
            pradr = data.get("pradr") or {}
            addr = pradr.get("addr") or {}
            bno = addr.get("bno") or addr.get("door_no") or ""
            flno = addr.get("flno") or ""
            street = addr.get("st") or addr.get("street") or ""
            district = addr.get("dst") or addr.get("district") or ""
            city = addr.get("city") or district or ""
            pincode = addr.get("pncd") or addr.get("pincode") or ""

            # Intelligent name split if > 40 chars
            if len(legal_name) > 40:
                words = legal_name.split()
                name1 = ""
                name2 = ""
                for w in words:
                    if len(name1) + len(w) + 1 <= 40:
                        name1 = f"{name1} {w}".strip()
                    else:
                        name2 = f"{name2} {w}".strip()
            else:
                name1 = legal_name
                name2 = trade_name

            extracted = {
                "name1": name1[:40],
                "name2": name2[:40],
                "gstin": gstin.upper(),
                "pan": gstin[2:12].upper() if len(gstin) >= 12 else "",
                "region": gstin[:2] if len(gstin) >= 2 else "29",
                "gst_status": status,
                "gst_reg_date": reg_date,
                "constitution": constitution,
                "house_no": f"{bno} {flno}".strip()[:20],
                "street": street[:60],
                "district": district[:40],
                "city": city[:40],
                "postal_code": pincode[:6],
                "search_term": (name1.split()[0] if name1 else "")[:20].upper(),
            }
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse GST JSON: {str(e)}")

    elif filename.endswith(".pdf"):
        try:
            reader = pypdf.PdfReader(io.BytesIO(content))
            text_pages = " ".join([page.extract_text() or "" for page in reader.pages])

            # Extract GSTIN via Regex
            gst_match = re.search(r"\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b", text_pages)
            gstin = gst_match.group(1) if gst_match else ""

            # Extract Legal Name
            name_match = re.search(r"Legal Name\s*[:\-]?\s*([A-Za-z0-9\s,\.\-&]+)", text_pages, re.I)
            legal_name = name_match.group(1).strip() if name_match else ""

            # Extract Constitution
            const_match = re.search(r"Constitution of Business\s*[:\-]?\s*([A-Za-z0-9\s,\.\-&]+)", text_pages, re.I)
            constitution = const_match.group(1).strip() if const_match else ""

            # Extract PIN code
            pin_match = re.search(r"\b([1-9][0-9]{5})\b", text_pages)
            pin = pin_match.group(1) if pin_match else ""

            # Split name if > 40 chars
            if len(legal_name) > 40:
                words = legal_name.split()
                name1, name2 = "", ""
                for w in words:
                    if len(name1) + len(w) + 1 <= 40:
                        name1 = f"{name1} {w}".strip()
                    else:
                        name2 = f"{name2} {w}".strip()
            else:
                name1 = legal_name
                name2 = ""

            extracted = {
                "name1": name1[:40],
                "name2": name2[:40],
                "gstin": gstin,
                "pan": gstin[2:12].upper() if len(gstin) >= 12 else "",
                "region": gstin[:2] if len(gstin) >= 2 else "29",
                "constitution": constitution,
                "postal_code": pin,
                "search_term": (name1.split()[0] if name1 else "")[:20].upper(),
            }
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed to parse REG-06 PDF: {str(e)}")

    else:
        raise HTTPException(status_code=400, detail="Supported formats for GST portal ingestion are .json and .pdf")

    return {"status": "success", "extracted": extracted}


# ===================================================================== #
# Step 1 documents: OCR (Image Describer) + Microvista verification
# ===================================================================== #
# Same pipeline as Become a Supplier in backend_java: the Image Describer service reads the
# document (/supplier-doc/extract), then Microvista verifies the numbers against the official
# registers. Every confirmed value is written straight into the request (always overwriting).
import concurrent.futures
import time
import httpx
from starlette.concurrency import run_in_threadpool

IMGDESC_URL = os.environ.get("IMAGE_DESCRIBER_BASE_URL", "http://127.0.0.1:7321")
MICROVISTA_AUTH_URL = "https://kycapi.microvistatech.com/api/Auth/GenerateAuthtoken"
MICROVISTA_API = "https://kycapi.microvistatech.com/api/v" + os.environ.get("MICROVISTA_API_VERSION", "1")
VERIFY_CACHE_DAYS = 30  # re-uploading the same GSTIN/PAN/account doesn't pay for a second check

STEP1_DOCS = ("gst_cert", "pan_cert", "cheque", "inc_cert", "msme_cert")
OCR_FIELDS = {
    "gst_cert": [{"key": "gstin", "label": "GSTIN"},
                 {"key": "legal_name", "label": "Legal name of business"},
                 {"key": "trade_name", "label": "Trade name, if any"},
                 {"key": "address", "label": "Address of principal place of business"}],
    "pan_cert": [{"key": "pan", "label": "Permanent Account Number (PAN)"},
                 {"key": "name", "label": "Name on the PAN card"}],
    "cheque": [{"key": "acct_holder", "label": "Account name as printed"},
               {"key": "bank_acct", "label": "Account number"},
               {"key": "ifsc", "label": "IFSC"},
               {"key": "bank_name", "label": "Bank name"}],
    "inc_cert": [{"key": "cin", "label": "Corporate Identity Number (CIN) or LLPIN"},
                 {"key": "company", "label": "Name of the company or LLP"},
                 {"key": "incorporated_on", "label": "Date of incorporation"}],
    "msme_cert": [{"key": "udyam", "label": "Udyam Registration Number"},
                  {"key": "enterprise", "label": "Name of enterprise"},
                  {"key": "enterprise_type", "label": "Type of enterprise (Micro, Small or Medium)"}],
}
# Read twice; if the two reads disagree the value is dropped rather than guessed.
OCR_DOUBLE_CHECK = {"gst_cert": ["gstin"], "pan_cert": ["pan"], "cheque": ["bank_acct", "ifsc"],
                    "inc_cert": ["cin"], "msme_cert": ["udyam"]}
CIN_RE = re.compile(r"^([LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})$")
UDYAM_RE = re.compile(r"^UDYAM-[A-Z]{2}-\d{2}-\d{7}$")

_mv_token: Dict[str, Any] = {"token": None, "expires": 0.0}
_DOC_COLUMNS_READY = False


def _ensure_doc_columns(db: Session) -> None:
    """Adds customer_documents.ocr_json/verify_json and the verification cache table, once."""
    global _DOC_COLUMNS_READY
    if _DOC_COLUMNS_READY:
        return
    for col in ("ocr_json", "verify_json"):
        exists = db.execute(text(
            "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() "
            "AND table_name = 'customer_documents' AND column_name = :c"), {"c": col}).scalar()
        if not exists:
            db.execute(text(f"ALTER TABLE customer_documents ADD COLUMN {col} TEXT NULL"))
    db.execute(text("""
        CREATE TABLE IF NOT EXISTS customer_verification_cache (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            kind VARCHAR(20) NOT NULL,
            value_key VARCHAR(120) NOT NULL,
            result_json TEXT NOT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            KEY idx_kind_value (kind, value_key)
        )"""))
    db.commit()
    _DOC_COLUMNS_READY = True


def _ocr(doc_type: str, content: bytes, filename: str) -> Dict[str, Any]:
    fields = OCR_FIELDS[doc_type]

    def one_pass() -> Dict[str, str]:
        try:
            r = httpx.post(f"{IMGDESC_URL}/supplier-doc/extract",
                           files={"file": (filename or doc_type, content)},
                           data={"fields": json.dumps(fields)}, timeout=90)
            r.raise_for_status()
            return {k: str(v or "").strip() for k, v in (r.json().get("values") or {}).items()}
        except Exception:
            return {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        a, b = list(pool.map(lambda _: one_pass(), range(2)))
    values = dict(a)
    uncertain = []
    for key in OCR_DOUBLE_CHECK[doc_type]:
        if a.get(key, "").upper().replace(" ", "") != b.get(key, "").upper().replace(" ", ""):
            values.pop(key, None)
            uncertain.append(key)
    if not a and not b:
        return {"values": {}, "uncertain": [], "error": "The document could not be read."}
    return {"values": values, "uncertain": uncertain}


def _microvista_creds(db: Session):
    tid = os.environ.get("MICROVISTA_TOKEN_ID", "")
    sec = os.environ.get("MICROVISTA_TOKEN_SECRET", "")
    if not (tid and sec):
        rows = dict(db.execute(text(
            "SELECT credential_key, credential_value FROM platform_credential "
            "WHERE credential_key IN ('microvista.token_id', 'microvista.token_secret')")).all())
        tid = tid or (rows.get("microvista.token_id") or "")
        sec = sec or (rows.get("microvista.token_secret") or "")
    if tid.startswith("${") or sec.startswith("${"):  # unfilled placeholder, not a real login
        return "", ""
    return tid, sec


def _mv_get(db: Session, path: str, params: Dict[str, str]) -> Dict[str, Any]:
    tid, sec = _microvista_creds(db)
    if not (tid and sec):
        raise RuntimeError("Microvista is not set up on this server yet")
    if not _mv_token["token"] or _mv_token["expires"] < time.time():
        r = httpx.get(MICROVISTA_AUTH_URL, params={"TokenID": tid, "TokenSecret": sec}, timeout=30).json()
        if not (r.get("IsSuccess") or r.get("isSuccess")):
            raise RuntimeError("Microvista login failed: " + str(r.get("Message") or r.get("message") or ""))
        _mv_token["token"] = (r.get("Data") or r.get("data") or {}).get("Token")
        _mv_token["expires"] = time.time() + 300
    resp = httpx.get(f"{MICROVISTA_API}{path}", params={"TokenID": tid, "TokenSecret": sec, **params},
                     headers={"Authorization": f"Bearer {_mv_token['token']}"}, timeout=60)
    if resp.status_code == 401:
        _mv_token["token"] = None
        return _mv_get(db, path, params)
    return resp.json()


def _cached_verify(db: Session, kind: str, key: str, fn) -> Dict[str, Any]:
    row = db.execute(text(
        "SELECT result_json FROM customer_verification_cache WHERE kind = :k AND value_key = :v "
        "AND created_at > NOW() - INTERVAL :d DAY ORDER BY id DESC LIMIT 1"),
        {"k": kind, "v": key, "d": VERIFY_CACHE_DAYS}).scalar()
    if row:
        out = json.loads(row)
        out["cached"] = True
        return out
    try:
        out = fn()
    except RuntimeError as e:
        return {"verified": False, "summary": f"Not checked: {e}.", "details": []}
    except Exception as e:
        return {"verified": False, "summary": f"Could not verify right now ({e.__class__.__name__}). Try again later.", "details": []}
    if out.get("verified") or out.get("definitive"):
        db.execute(text("INSERT INTO customer_verification_cache (kind, value_key, result_json) VALUES (:k, :v, :j)"),
                   {"k": kind, "v": key, "j": json.dumps(out)})
        db.commit()
    return out


def _ok(res: Dict[str, Any]) -> bool:
    return bool(res.get("isSuccess") or res.get("IsSuccess"))


def _data(res: Dict[str, Any]):
    return res.get("data") or res.get("Data")


def _verify_gstin(db: Session, gstin: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/GstinVerification/GetGstinVerification", {"gstin": gstin})
        tp = (_data(res) or {}).get("appSCommonSearchTPResponse") if _ok(res) else None
        if not tp:
            return {"verified": False, "definitive": _ok(res), "summary": res.get("message") or res.get("Message") or "No record found for this GSTIN.", "details": []}
        addr = ((tp.get("pradr") or {}).get("addr")) or {}
        return {
            "verified": True,
            "summary": " — ".join(x for x in [tp.get("sts"), tp.get("lgnm")] if x),
            "details": [{"label": k, "value": v} for k, v in [
                ("Legal name", tp.get("lgnm")), ("Trade name", tp.get("tradeNam")),
                ("Constitution of business", tp.get("ctb")), ("Taxpayer type", tp.get("dty")),
                ("Status", tp.get("sts")), ("Registered from", tp.get("rgdt")),
                ("State jurisdiction", tp.get("stj")),
                ("Registered address", ", ".join(x for x in [addr.get("flno"), addr.get("bno"), addr.get("bnm"), addr.get("st"),
                                                              addr.get("loc"), addr.get("dst"), addr.get("stcd"), addr.get("pncd")] if x)),
            ] if v],
            "raw": {"lgnm": tp.get("lgnm"), "tradeNam": tp.get("tradeNam"), "ctb": tp.get("ctb"), "dty": tp.get("dty"),
                    "sts": tp.get("sts"), "rgdt": tp.get("rgdt"), "addr": addr},
        }
    return _cached_verify(db, "gstin", gstin, run)


def _verify_pan(db: Session, pan: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/BasicPanVerification/VerifyPan", {"pan": pan})
        d = _data(res) if _ok(res) else None
        if not d:
            return {"verified": False, "definitive": _ok(res), "summary": res.get("message") or res.get("Message") or "No record found for this PAN.", "details": []}
        return {"verified": True,
                "summary": " — ".join(x for x in [d.get("paN_STATUS"), d.get("user_Full_Name")] if x),
                "details": [{"label": k, "value": v} for k, v in [("Name as per PAN", d.get("user_Full_Name")), ("PAN status", d.get("paN_STATUS"))] if v]}
    return _cached_verify(db, "pan", pan, run)


def _verify_pan_gst(db: Session, pan: str, gstin: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/PanToGST/GetPanToGstDetails", {"panNO": pan, "IsFromExcel": "true"})
        if not _ok(res):
            raise RuntimeError("lookup failed")
        lst = (_data(res) or {}).get("gstinResList") or []
        matched = any((g.get("gstin") or "").upper() == gstin for g in lst)
        return {"verified": matched, "definitive": True,
                "summary": "GSTIN is registered against this PAN." if matched else "This GSTIN is NOT registered against this PAN.",
                "details": [{"label": g.get("gstin"), "value": g.get("authStatus")} for g in lst if g.get("gstin")]}
    return _cached_verify(db, "pan_gst", f"{pan}:{gstin}", run)


def _verify_bank(db: Session, acct: str, ifsc: str, name: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/BankVerification/VerifyBank", {"account_number": acct, "ifsc": ifsc, "name": name or "NA"})
        d = _data(res) if _ok(res) else None
        if not d:
            return {"verified": False, "definitive": _ok(res), "summary": res.get("message") or res.get("Message") or "No record found for this bank account.", "details": []}
        status = d.get("result_status") or ""
        valid = status.strip().upper().replace(" ", "_") == "ACCOUNT_VALID"
        return {"verified": valid, "definitive": True,
                "summary": " — ".join(x for x in [status, d.get("result_name")] if x),
                "details": [{"label": k, "value": v} for k, v in [("Account status", status), ("Name as per bank", d.get("result_name"))] if v],
                "raw": {"result_name": d.get("result_name")}}
    return _cached_verify(db, "bank", f"{acct}:{ifsc}", run)


def _verify_cin(db: Session, cin: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/CIN/GetCompanyDetails", {"CINorLLPorFCRN": cin})
        d = _data(res) if _ok(res) else None
        c = (d or {}).get("companyData")
        if not c:
            return {"verified": False, "definitive": _ok(res), "summary": res.get("Message") or res.get("message") or "No record found for this CIN.", "details": []}
        details = [{"label": k, "value": v} for k, v in [("Company name", c.get("company")), ("Date of incorporation", c.get("dateOfIncorporation"))] if v]
        for dr in (d.get("directorData") or [])[:8]:
            name = " ".join(x for x in [dr.get("FirstName"), dr.get("MiddleName"), dr.get("LastName")] if x)
            if name:
                details.append({"label": "Director", "value": f"{name} ({dr.get('DINOrPAN') or ''})".strip()})
        return {"verified": True, "summary": c.get("company") or "Company found", "details": details}
    return _cached_verify(db, "cin", cin, run)


def _verify_udyam(db: Session, urn: str) -> Dict[str, Any]:
    def run():
        res = _mv_get(db, "/MSME/GetUdyamDetails", {"urn": urn})
        d = _data(res) if _ok(res) else None
        reg = ((d or {}).get("msmeResponse") or {}).get("reg_details")
        if not reg:
            return {"verified": False, "definitive": _ok(res), "summary": res.get("message") or res.get("Message") or "No record found for this Udyam number.", "details": []}
        etype = reg.get("typeOfEnterprise") or ""
        return {"verified": True,
                "summary": " — ".join(x for x in [reg.get("nameOfEnterprise"), f"{etype} enterprise" if etype else ""] if x),
                "details": [{"label": k, "value": v} for k, v in [("Enterprise", reg.get("nameOfEnterprise")), ("Type", etype),
                            ("Registration number", reg.get("urn")), ("Registered on", reg.get("dateOfUdyamReg"))] if v],
                "raw": {"type": etype}}
    return _cached_verify(db, "udyam", urn, run)


def _split_name(name: str):
    name = " ".join((name or "").split())
    if len(name) <= 40:
        return name, ""
    n1, n2 = "", ""
    for w in name.split():
        if not n2 and len(n1) + len(w) + 1 <= 40:
            n1 = f"{n1} {w}".strip()
        else:
            n2 = f"{n2} {w}".strip()
    return n1, n2[:40]


def _iso_date(d: str) -> str:
    m = re.fullmatch(r"(\d{2})/(\d{2})/(\d{4})", (d or "").strip())
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else (d or "")


def _gst_reg_type(dty: str) -> str:
    t = (dty or "").upper()
    if "COMPOSITION" in t:
        return "COMP"
    if "SEZ" in t:
        return "SEZ"
    return "REG" if t else ""


def _analyze_step1_document(db: Session, req_id: int, doc_type: str, content: bytes, filename: str) -> Dict[str, Any]:
    """OCR the document, verify it with Microvista, and return the values to write into the request."""
    ocr = _ocr(doc_type, content, filename)
    v = ocr["values"]
    fills: Dict[str, Any] = {}
    checks: List[Dict[str, Any]] = []
    req = db.execute(text("SELECT gstin, pan, name1, acct_holder FROM customer_requests WHERE id = :id"),
                     {"id": req_id}).mappings().first() or {}

    if doc_type == "gst_cert":
        gstin = re.sub(r"\s", "", v.get("gstin", "")).upper()
        if is_valid_gstin(gstin):
            fills.update({"gstin": gstin, "pan": gstin[2:12], "region": gstin[:2], "country": "IN"})
            n1, n2 = _split_name(v.get("legal_name", ""))
            if n1:
                fills.update({"name1": n1, "name2": n2 or (v.get("trade_name") or "")[:40]})
            res = _verify_gstin(db, gstin)
            checks.append({"title": "GSTIN (GST portal)", **{k: res.get(k) for k in ("verified", "summary", "details", "cached")}})
            raw = res.get("raw") or {}
            if res.get("verified") and raw:
                n1, n2 = _split_name(raw.get("lgnm") or "")
                a = raw.get("addr") or {}
                fills.update({
                    "name1": n1, "name2": n2 or (raw.get("tradeNam") or "")[:40],
                    "gst_status": (raw.get("sts") or "")[:32], "gst_reg_date": _iso_date(raw.get("rgdt"))[:32],
                    "constitution": (raw.get("ctb") or "")[:100], "gst_reg_type": _gst_reg_type(raw.get("dty")),
                    "house_no": " ".join(x for x in [a.get("bno"), a.get("flno")] if x)[:20],
                    "street": ", ".join(x for x in [a.get("bnm"), a.get("st")] if x)[:60],
                    "street2": (a.get("loc") or "")[:60],
                    "district": (a.get("dst") or "").title()[:40],
                    "city": (a.get("city") or a.get("loc") or a.get("dst") or "").title()[:40],
                    "postal_code": (a.get("pncd") or "")[:6],
                })
            pin = fills.get("postal_code") or ""
            if re.fullmatch(r"[1-9]\d{5}", pin):
                row = _pin_data().get(pin)
                if row:
                    fills["district"] = row[0].title()[:40]
                    fills["city"] = _city_for(row[0], row[1])[:40]
                    fills["area_tier"] = suggest_area_tier(row[0], row[1])
            if not fills.get("name1"):
                fills.pop("name1", None)
            if fills.get("name1"):
                fills["search_term"] = fills["name1"].split()[0][:20].upper()
            fills = {k: val for k, val in fills.items() if val}
        else:
            checks.append({"title": "GSTIN", "verified": False, "summary": "No valid GSTIN could be read from this document. Check the file or enter it in Tax & GST.", "details": []})

    elif doc_type == "pan_cert":
        pan = re.sub(r"\s", "", v.get("pan", "")).upper()
        if is_valid_pan(pan):
            fills["pan"] = pan
            res = _verify_pan(db, pan)
            checks.append({"title": "PAN (Income Tax Dept.)", **{k: res.get(k) for k in ("verified", "summary", "details", "cached")}})
            gstin = (req.get("gstin") or "").upper()
            if is_valid_gstin(gstin):
                m = _verify_pan_gst(db, pan, gstin)
                checks.append({"title": "PAN ↔ GSTIN match", **{k: m.get(k) for k in ("verified", "summary", "details", "cached")}})
        else:
            checks.append({"title": "PAN", "verified": False, "summary": "No valid PAN could be read from this document.", "details": []})

    elif doc_type == "cheque":
        acct = re.sub(r"\D", "", v.get("bank_acct", ""))
        ifsc = re.sub(r"\s", "", v.get("ifsc", "")).upper()
        holder = (v.get("acct_holder") or "").strip()
        if is_valid_ifsc(ifsc):
            fills["ifsc"] = ifsc
        if is_valid_account(acct):
            fills["bank_acct"] = acct
        if holder:
            fills["acct_holder"] = holder[:100]
        if v.get("bank_name"):
            fills["bank_name"] = v["bank_name"][:100]
        fills["bank_country"] = "IN"
        if is_valid_ifsc(ifsc) and is_valid_account(acct):
            res = _verify_bank(db, acct, ifsc, holder or req.get("name1") or "")
            checks.append({"title": "Bank account (penny drop)", **{k: res.get(k) for k in ("verified", "summary", "details", "cached")}})
            bank_name = (res.get("raw") or {}).get("result_name")
            if res.get("verified") and bank_name:
                fills["acct_holder"] = bank_name[:100]
        else:
            checks.append({"title": "Bank account", "verified": False, "summary": "Account number / IFSC could not be read clearly. Check them in Bank & documents.", "details": []})

    elif doc_type == "inc_cert":
        cin = re.sub(r"\s", "", v.get("cin", "")).upper()
        if CIN_RE.match(cin):
            fills["cin"] = cin[:32]
            res = _verify_cin(db, cin)
            checks.append({"title": "CIN / LLPIN (Ministry of Corporate Affairs)", **{k: res.get(k) for k in ("verified", "summary", "details", "cached")}})
        else:
            checks.append({"title": "CIN / LLPIN", "verified": False, "summary": "No valid CIN or LLPIN could be read from this document.", "details": []})

    elif doc_type == "msme_cert":
        urn = re.sub(r"\s", "", v.get("udyam", "")).upper()
        if UDYAM_RE.match(urn):
            fills["udyam"] = urn[:32]
            ocr_type = (v.get("enterprise_type") or "").strip().title()
            if ocr_type in ("Micro", "Small", "Medium"):
                fills["msme_type"] = ocr_type
            res = _verify_udyam(db, urn)
            checks.append({"title": "Udyam (MSME portal)", **{k: res.get(k) for k in ("verified", "summary", "details", "cached")}})
            mv_type = ((res.get("raw") or {}).get("type") or "").strip().title()
            if res.get("verified") and mv_type:
                fills["msme_type"] = mv_type[:32]
        else:
            checks.append({"title": "Udyam", "verified": False, "summary": "No valid Udyam number (UDYAM-XX-00-0000000) could be read from this document.", "details": []})

    return {"ocr": ocr, "checks": checks, "fills": fills}


# ===================================================================== #
# Document Upload & OCR Text Extraction
# ===================================================================== #
@router.post("/requests/{id}/documents/{doc_type}")
async def upload_customer_document(
    id: int,
    doc_type: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    """
    Upload document copy (GST, PAN, INC, Cheque, MSME).
    Verifies magic bytes, reads text with PyPDF, and validates against customer data.
    """
    if doc_type not in STEP1_DOCS and doc_type not in qualification.DOC_CODES:
        raise HTTPException(status_code=400, detail="Unknown document type")
    if db.execute(text("SELECT 1 FROM customer_requests WHERE id = :id"), {"id": id}).first() is None:
        raise HTTPException(status_code=404, detail="Customer request not found")
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    # Magic byte verification
    is_pdf = content.startswith(b"%PDF")
    is_png = content.startswith(b"\x89PNG")
    is_jpg = content.startswith(b"\xff\xd8")
    if not (is_pdf or is_png or is_jpg):
        raise HTTPException(status_code=400, detail="Invalid file format (only PDF, PNG, and JPG allowed)")

    sha256 = hashlib.sha256(content).hexdigest()
    ext = ".pdf" if is_pdf else (".png" if is_png else ".jpg")
    storage_name = f"req_{id}_{doc_type}_{sha256[:10]}{ext}"
    storage_path = os.path.join(UPLOAD_BASE, storage_name)

    with open(storage_path, "wb") as f:
        f.write(content)

    # Verification Note
    extract_note = "Document stored successfully."
    note_kind = "ok"

    # Get customer PAN & GSTIN for cross-verification
    req_row = db.execute(text("SELECT gstin, pan, ifsc FROM customer_requests WHERE id = :id"), {"id": id}).mappings().first()
    expected_pan = (req_row.get("pan") or "").upper() if req_row else ""
    expected_gstin = (req_row.get("gstin") or "").upper() if req_row else ""
    expected_ifsc = (req_row.get("ifsc") or "").upper() if req_row else ""

    if is_pdf:
        try:
            reader = pypdf.PdfReader(io.BytesIO(content))
            extracted_text = " ".join([p.extract_text() or "" for p in reader.pages]).upper()
            if doc_type == "pan_cert" and expected_pan:
                if expected_pan in extracted_text:
                    extract_note = f"Verified: PAN {expected_pan} matched in document text."
                    note_kind = "ok"
                else:
                    extract_note = f"Warning: PAN {expected_pan} not detected in text layer (scanned or needs manual review)."
                    note_kind = "warn"
            elif doc_type == "gst_cert" and expected_gstin:
                if expected_gstin in extracted_text:
                    extract_note = f"Verified: GSTIN {expected_gstin} matched in document text."
                    note_kind = "ok"
                else:
                    extract_note = f"Warning: GSTIN {expected_gstin} not detected in text layer."
                    note_kind = "warn"
            elif doc_type == "cheque" and expected_ifsc:
                if expected_ifsc in extracted_text:
                    extract_note = f"Verified: IFSC {expected_ifsc} found on cheque text."
                    note_kind = "ok"
                else:
                    extract_note = "Scanned cheque image uploaded; manual review required."
                    note_kind = "warn"
        except Exception:
            extract_note = "Text extraction skipped (scanned PDF); manual review required."
            note_kind = "warn"
    else:
        extract_note = "Image uploaded; visual verification required."
        note_kind = "warn"

    # Step 1 documents: read + verify, then write the confirmed values into the request.
    analysis = None
    if doc_type in STEP1_DOCS:
        _ensure_doc_columns(db)
        analysis = await run_in_threadpool(_analyze_step1_document, db, id, doc_type, content, file.filename or storage_name)
        fills = analysis["fills"]
        if fills:
            ensure_extra_columns(db)
            sets = ", ".join(f"{k} = :{k}" for k in fills)
            db.execute(text(f"UPDATE customer_requests SET {sets}, updated_at = NOW() WHERE id = :id"), {**fills, "id": id})
            if fills.get("postal_code"):
                from routers import transport
                transport.assign_to_customer(db, id, fills["postal_code"])
        checks = analysis["checks"]
        if checks and all(c.get("verified") for c in checks):
            extract_note, note_kind = "Verified: " + "; ".join(c["summary"] for c in checks if c.get("summary")), "ok"
        elif checks:
            extract_note, note_kind = "; ".join(f"{c['title']}: {c['summary']}" for c in checks), "warn"

    if doc_type in qualification.DOC_CODES:
        # Several files are fine here (three years of accounts, two tax returns); only the same file again is ignored.
        extract_note, note_kind = "Uploaded.", "ok"
        db.execute(text("DELETE FROM customer_documents WHERE request_id = :id AND doc_type = :dt AND sha256 = :s"), {"id": id, "dt": doc_type, "s": sha256})
    else:
        # Remove existing doc of same type for this request
        db.execute(text("DELETE FROM customer_documents WHERE request_id = :id AND doc_type = :dt"), {"id": id, "dt": doc_type})

    # Insert document record
    insert_sql = text("""
        INSERT INTO customer_documents (
            request_id, doc_type, file_name, content_type, size_bytes,
            sha256, storage_path, extract_note, note_kind
        ) VALUES (
            :id, :dt, :fn, :ct, :sz, :sha, :sp, :note, :kind
        )
    """)
    db.execute(insert_sql, {
        "id": id,
        "dt": doc_type,
        "fn": file.filename or storage_name,
        "ct": "application/pdf" if is_pdf else "image/png" if is_png else "image/jpeg",  # never what the sender claims
        "sz": len(content),
        "sha": sha256,
        "sp": storage_path,
        "note": extract_note,
        "kind": note_kind
    })
    if analysis is not None:
        db.execute(text("UPDATE customer_documents SET ocr_json = :o, verify_json = :v "
                        "WHERE request_id = :id AND doc_type = :dt"),
                   {"o": json.dumps(analysis["ocr"]), "v": json.dumps(analysis["checks"]), "id": id, "dt": doc_type})
    db.commit()

    return {
        "status": "success",
        "doc_type": doc_type,
        "extract_note": extract_note,
        "note_kind": note_kind,
        "ocr": analysis["ocr"] if analysis else None,
        "checks": analysis["checks"] if analysis else None,
        "filled": sorted(analysis["fills"].keys()) if analysis else [],
    }


def store_question_file(db: Session, id: int, doc_type: str, content: bytes, filename: str) -> str:
    """A file given as the answer to a question. Replaces the earlier one; nothing is read from it."""
    ext = ".pdf" if content.startswith(b"%PDF") else ".png" if content.startswith(b"\x89PNG") else ".jpg" if content.startswith(b"\xff\xd8") else None
    if not ext:
        raise HTTPException(status_code=400, detail="Invalid file format (only PDF, PNG, and JPG allowed)")
    sha = hashlib.sha256(content).hexdigest()
    path = os.path.join(UPLOAD_BASE, f"req_{id}_{doc_type}_{sha[:10]}{ext}")
    with open(path, "wb") as f:
        f.write(content)
    db.execute(text("DELETE FROM customer_documents WHERE request_id = :id AND doc_type = :dt"), {"id": id, "dt": doc_type})
    db.execute(text("INSERT INTO customer_documents (request_id, doc_type, file_name, content_type, size_bytes, sha256, storage_path, extract_note, note_kind) "
                    "VALUES (:id, :dt, :fn, :ct, :sz, :sha, :sp, 'Uploaded.', 'ok')"),
               {"id": id, "dt": doc_type, "fn": filename, "ct": {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg"}[ext], "sz": len(content), "sha": sha, "sp": path})
    db.commit()
    return filename


@router.get("/requests/{id}/documents/{doc_id}/file")
def download_customer_document(id: int, doc_id: int, db: Session = Depends(get_db)):
    """Download an uploaded customer document."""
    doc = db.execute(
        text("SELECT storage_path, file_name, content_type FROM customer_documents WHERE id = :doc_id AND request_id = :id"),
        {"doc_id": doc_id, "id": id}
    ).mappings().first()
    if not doc or not os.path.exists(doc["storage_path"]):
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(
        doc["storage_path"],
        filename=doc["file_name"],
        media_type=doc["content_type"] or "application/octet-stream"
    )


@router.delete("/requests/{id}/documents/{doc_id}")
def delete_customer_document(id: int, doc_id: int, db: Session = Depends(get_db)):
    """Delete a customer document."""
    doc = db.execute(
        text("SELECT storage_path FROM customer_documents WHERE id = :doc_id AND request_id = :id"),
        {"doc_id": doc_id, "id": id}
    ).mappings().first()
    if doc and os.path.exists(doc["storage_path"]):
        try:
            os.remove(doc["storage_path"])
        except Exception:
            pass

    db.execute(text("DELETE FROM customer_documents WHERE id = :doc_id AND request_id = :id"), {"doc_id": doc_id, "id": id})
    db.commit()
    return {"status": "success", "message": "Document deleted"}


# ===================================================================== #
# SAP Technical CSV / JSON Export
# ===================================================================== #
@router.get("/requests/{id}/export")
def export_customer_request_sap(
    id: int,
    format: str = Query("csv", regex="^(csv|json)$"),
    db: Session = Depends(get_db)
):
    """Export customer master request tagged with exact SAP technical table-field keys."""
    req_data = get_customer_request(id, db)
    comp = req_data.get("company_code_data") or {}
    sales = req_data.get("sales_area_data") or {}
    carrier = None
    if sales.get("transporter_id"):
        from routers import transport
        transport.ensure_schema(db)
        carrier = db.execute(text("SELECT sap_vendor, partner_function FROM transporters WHERE id = :id"), {"id": sales["transporter_id"]}).mappings().first()

    sap_fields = {
        # General & Address (BUT000 / ADRC)
        "BUT000-BU_GROUP": req_data.get("bp_grouping"),
        "BUT000-TYPE": req_data.get("bp_category"),
        "BUT000-TITLE": req_data.get("title"),
        "BUT000-NAME_ORG1": req_data.get("name1"),
        "BUT000-NAME_ORG2": req_data.get("name2"),
        "BUT000-BU_SORT1": req_data.get("search_term"),
        "BUT000-LANGU_CORR": req_data.get("language"),
        "ADRC-HOUSE_NUM1": req_data.get("house_no"),
        "ADRC-STREET": req_data.get("street"),
        "ADRC-STR_SUPPL1": req_data.get("street2"),
        "ADRC-CITY1": req_data.get("city"),
        "ADRC-CITY2": req_data.get("district"),
        "ADRC-POST_CODE1": req_data.get("postal_code"),
        "ADRC-COUNTRY": req_data.get("country"),
        "ADRC-REGION": req_data.get("region"),
        "ZZ-AREA_TIER": req_data.get("area_tier"),
        "ADRC-TEL_NUMBER": req_data.get("phone") or req_data.get("mobile"),
        "ADRC-SMTP_ADDR": req_data.get("email"),
        # Tax (DFKKBPTAXNUM / J_1IPANNO)
        "DFKKBPTAXNUM-TAXNUM": req_data.get("gstin"),
        "J_1IPANNO": req_data.get("pan"),
        "ZZ-TAN": req_data.get("tan"),
        # Finance - FLCU00 (KNB1 / KNBW)
        "KNB1-BUKRS": comp.get("company_code"),
        "KNB1-AKONT": comp.get("recon_account"),
        "KNB1-ZTERM": comp.get("fin_pay_terms"),
        "KNB1-ZWELS": comp.get("pay_methods"),
        "KNB1-ZUAWA": comp.get("sort_key"),
        "KNB1-TOGRU": comp.get("tol_group"),
        "KNKK-KLIMK": comp.get("credit_limit"),
        # Sales Area - FLCU01 (KNVV)
        "KNVV-VKORG": sales.get("sales_org"),
        "KNVV-VTWEG": sales.get("dist_channel"),
        "KNVV-SPART": sales.get("division"),
        "KNVV-WAERS": sales.get("currency"),
        "KNVV-KALKS": sales.get("pricing_proc"),
        "KNVV-VWERK": sales.get("del_plant"),
        "KNVV-VSBED": sales.get("ship_cond"),
        "KNVV-INCO1": sales.get("inco1"),
        "KNVV-INCO2": sales.get("inco2"),
        "KNVV-ZTERM": sales.get("sales_pay_terms"),
        "KNVV-KTGRD": sales.get("acct_assign"),
        "KNVV-BZIRK": sales.get("sales_district"),
        "KNVV-KDGRP": sales.get("cust_group"),
        "KNVV-VKBUR": sales.get("sales_office"),
        "KNVV-VKGRP": sales.get("sales_group"),
        "KNVV-BEGRU": sales.get("auth_group"),
        "KNVV-EIKTO": sales.get("account_at_customer"),
        "KNVV-AWAHR": sales.get("order_probability"),
        "ADRC-TRANSPZONE": sales.get("transport_zone"),
        "KNVP-PARVW": carrier["partner_function"] if carrier else None,
        "KNVP-LIFNR": carrier["sap_vendor"] if carrier else None,
        # Bank (LFBK / BUT0BK)
        "BUT0BK-BANKS": req_data.get("bank_country"),
        "BUT0BK-BANKL": req_data.get("ifsc"),
        "BUT0BK-BANKN": req_data.get("bank_acct"),
        "BUT0BK-KOINH": req_data.get("acct_holder"),
        "BNKA-BRNCH": req_data.get("bank_branch"),
    }

    if format.lower() == "json":
        return Response(
            content=json.dumps(sap_fields, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f"attachment; filename={req_data.get('request_no')}_SAP_CMR.json"}
        )

    # CSV Format
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["SAP_TECHNICAL_FIELD", "DESCRIPTION", "FIELD_VALUE"])
    for k, v in sap_fields.items():
        writer.writerow([k, "", v or ""])

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={req_data.get('request_no')}_SAP_CMR.csv"}
    )

