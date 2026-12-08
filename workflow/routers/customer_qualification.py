"""
Customer qualification: the questionnaire, document checklist and scorecard at the end of a customer request.

Source: "Customer Qualification Questionnaire" (Word document, Dec 2026). Question numbers are the ones
in that document. Questions the customer form already answers are left out on purpose:
  A1, A2 names · A3 constitution · A5 CIN · A6 GSTIN and type · A7 PAN and TAN · A8 Udyam · A9 address
  B28 Incoterms · D9 bank account · D23 GSTIN status (checked through Microvista)
  D34 currency · D35 reconciliation account and grouping · D36 tax classification
and D37 keeps only the credit control area. Checklist items E2, E3, E4, E6 and E11 are the documents
uploaded in step 1. Section G (sign-off) is not here: approval works as for every customer request.
"""
import json
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session


def q(qid: str, label: str, kind: str = "text", options: Optional[List[str]] = None, hint: str = "", details: str = "") -> Dict[str, Any]:
    """kind: text | area | number | date | choice. `details`: label of a second box shown next to a choice."""
    return {"id": qid, "label": label, "kind": kind, "options": options or [], "hint": hint, "details": details}


def yn(qid: str, label: str, details: str = "", na: bool = False) -> Dict[str, Any]:
    return q(qid, label, "choice", ["Yes", "No"] + (["Not applicable"] if na else []), details=details)


SECTIONS: List[Dict[str, Any]] = [
    {"id": "H", "title": "About this request", "owner": "Sales", "groups": [{"title": "", "questions": [
        q("H1", "Sales owner"), q("H2", "Reporting manager"), q("H3", "Region / territory"),
        q("H4", "Customer type", "choice", ["Distributor", "Dealer", "Retailer", "Direct / key account", "Institutional", "Export", "Other"]),
        q("H5", "Channel / segment"), q("H6", "New or re-activation", "choice", ["New", "Re-activation"]), q("H7", "Proposed start date", "date"),
    ]}]},
    {"id": "A", "title": "A. Customer identity", "owner": "Sales", "groups": [{"title": "", "questions": [
        q("A4", "Date of incorporation or year business was established"),
        q("A10", "Bill-to address, if different", "area"),
        q("A11", "Ship-to addresses and warehouse locations", "area", hint="One per line"),
        q("A12", "Owners, partners or directors and their shareholding", "area"),
        q("A13", "Key contacts: owner, purchase, accounts, logistics", "area", hint="Name, phone and email of each"),
        q("A14", "Parent, group or sister concerns; any existing account with us under another name", "area"),
        yn("A15", "Any relationship between the customer's owners and our employees or directors?", "Details"),
        q("A16", "Industry licences needed to trade in our products", hint="Licence number and validity"),
    ]}]},
    {"id": "B", "title": "B. Sales assessment", "owner": "Sales", "groups": [
        {"title": "Business profile and potential", "questions": [
            q("B1", "Nature of business and main product lines handled", "area"),
            q("B2", "Years of experience in this or a related category"),
            q("B3", "Annual turnover, last three years", hint="Year 1 / Year 2 / Year 3"),
            q("B4", "Geographic area or market covered"),
            q("B5", "Number and type of the customer's own customers", hint="Outlets, sub-dealers, end users"),
            q("B6", "Top five customers and their share of sales", "area"),
            q("B7", "Total annual purchase of our category from all sources"),
            q("B8", "Expected annual purchase from us, years 1 to 3", hint="Value and volume"),
            q("B9", "Expected product mix by product group"),
            q("B10", "Expected order frequency and average order size"),
        ]},
        {"title": "Market position and competition", "questions": [
            q("B11", "Competing brands handled, with approximate share", "area"),
            yn("B12", "Will the customer continue with competing brands?", "Which brands"),
            q("B13", "Why does the customer want to deal with us?", "area"),
            yn("B14", "Overlap with an existing customer's territory or accounts?", "How conflict will be managed"),
            q("B15", "Is the business incremental, or a shift from an existing customer?", "choice", ["Incremental", "Shift", "Mixed"]),
            q("B16", "How was this customer identified?", "choice", ["Referral", "Enquiry", "Cold call", "Tender", "Other"]),
            q("B17", "Market reputation: at least two trade references", "area", hint="Names and comments"),
        ]},
        {"title": "Capability and infrastructure", "questions": [
            q("B18", "Number of sales staff and their coverage"),
            q("B19", "Warehouse or storage area and conditions", hint="Owned or rented, size, special storage"),
            q("B20", "Delivery vehicles and logistics arrangements"),
            q("B21", "Systems used for billing and stock"),
            yn("B22", "Willing to share secondary sales and stock data?", "How often"),
            q("B23", "Technical or after-sales service capability, if needed"),
            yn("B24", "Is there a succession or second line of management?"),
        ]},
        {"title": "Proposed commercial terms", "questions": [
            q("B25", "Price list / price group proposed"),
            q("B26", "Discounts, rebates or schemes; any deviation from policy", "area", hint="State the deviation and why"),
            q("B27", "Estimated gross margin after all discounts (%)", "number"),
            q("B29", "Minimum order quantity and stock-holding commitment"),
            q("B30", "Annual sales target agreed with the customer"),
            yn("B31", "Exclusivity requested by the customer or by us?", "Scope"),
            q("B32", "Agreement type and tenure", "choice", ["Dealer", "Distributor", "Supply agreement"], details="Period"),
            q("B33", "Visit to the customer's premises", hint="Date of visit and who visited"),
        ]},
    ]},
    {"id": "C", "title": "C. Marketing assessment", "owner": "Marketing", "groups": [
        {"title": "Segment and brand fit", "questions": [
            q("C1", "Market segment and sub-segment served"),
            q("C2", "Is this segment a priority in the marketing plan?", "choice", ["Priority", "Secondary", "Not targeted"]),
            q("C3", "End-use applications or consumer profile reached"),
            yn("C4", "Does the customer open a new geography, segment or application?", "Describe"),
            q("C5", "Positioning of the brands handled today", "choice", ["Premium", "Mid", "Economy"]),
            yn("C6", "Is the customer's image consistent with our brand standards?", "Any concerns"),
            q("C7", "Risk of grey-market sales, undercutting or sales outside territory", "choice", ["Low", "Medium", "High"]),
        ]},
        {"title": "Reach and promotion", "questions": [
            q("C8", "Showroom or outlet location, size and visibility"),
            yn("C9", "Willing to display our branding and merchandising material?"),
            q("C10", "Online presence: website, marketplaces, social media", hint="Links"),
            yn("C11", "Does the customer sell online?", "Platforms and pricing policy"),
            q("C12", "Promotional activities run today"),
            yn("C13", "Willing to take part in or co-fund our campaigns?", "Budget, if any"),
            q("C14", "Marketing support expected from us", "area", hint="Items and estimated cost"),
            yn("C15", "Willing to attend product training?"),
        ]},
        {"title": "Market intelligence and data", "questions": [
            yn("C16", "Willing to share market feedback, competitor pricing and complaints?"),
            yn("C17", "Keeps an end-customer database that can be shared lawfully?"),
            q("C18", "Consent to our marketing communications, preferred channel", "choice", ["Email", "SMS", "WhatsApp", "Post", "No consent"]),
            yn("C19", "Consent to be named as a customer or reference?"),
            q("C20", "Awards, certifications or associations"),
        ]},
    ]},
    {"id": "D", "title": "D. Finance and credit assessment", "owner": "Finance", "groups": [
        {"title": "Financial standing", "questions": [
            q("D1", "Net worth / owners' capital, latest balance sheet"),
            q("D2", "Turnover, net profit and operating cash flow, last three years", "area", hint="From audited statements or tax returns"),
            q("D3", "Total borrowings and lenders"),
            q("D4", "Working capital limits sanctioned and current use"),
            q("D5", "Key ratios", hint="Current ratio, debt to equity, debtor days, creditor days"),
            yn("D6", "Are the financial statements audited?", "Any qualification by the auditor"),
            q("D7", "External credit rating or bureau score", hint="Agency, rating, date"),
            q("D8", "Major fixed assets or property owned"),
        ]},
        {"title": "Banking and payment behaviour", "questions": [
            q("D10", "Years with the current bank"),
            yn("D11", "Cheque returns or payment defaults in the last 12 months?", "Count and reasons"),
            q("D12", "Payment record with suppliers: at least two references", "area", hint="Names, terms given, comments"),
            yn("D13", "Any overdue or write-off with us or our group in the past?", "Details"),
            q("D14", "Preferred payment mode", "choice", ["Bank transfer", "Cheque", "Letter of credit", "Channel finance", "Other"]),
        ]},
        {"title": "Credit proposal", "questions": [
            q("D15", "Payment terms requested by the customer", hint="Advance, or days of credit"),
            q("D16", "Credit limit requested, with basis", hint="e.g. monthly sales x credit days"),
            q("D17", "Payment terms and credit limit recommended by finance"),
            q("D18", "Security offered", "choice", ["Bank guarantee", "Security deposit", "Letter of credit", "Post-dated cheques", "Personal guarantee", "None"]),
            q("D19", "Value and validity of the security"),
            yn("D20", "Is credit insurance or channel financing available?"),
            yn("D21", "Interest on overdue payments accepted?", "Rate"),
            q("D22", "Credit review date", "date", hint="Recommended within 6 to 12 months"),
        ]},
        {"title": "Tax, legal and compliance", "questions": [
            yn("D24", "Indirect tax returns filed regularly, last six periods?"),
            yn("D25", "Income tax returns filed for the last two years?"),
            yn("D26", "Tax withholding or collection at source applicable?", "Any lower-deduction certificate"),
            yn("D27", "Is e-invoicing applicable to the customer?"),
            yn("D28", "Pending litigation, insolvency or tax demands?", "Details"),
            yn("D29", "Screened against sanctions, denied-party and defaulter lists?", "Date and result"),
            yn("D30", "Identity and address of owners or directors verified?"),
            yn("D31", "Any owner or director a politically exposed person or government official?"),
            yn("D32", "Code of conduct and anti-bribery policy accepted?"),
            yn("D33", "Export customers: country risk, currency and exchange control reviewed?", na=True),
        ]},
        {"title": "Customer master accounting data", "questions": [
            q("D37", "Credit control area"),
            q("D38", "Email for invoices, statements and balance confirmations"),
            q("D39", "Duplicate check: no existing code with the same tax number, name or address", hint="Checked by and date"),
        ]},
    ]},
]
QUESTIONS = {x["id"]: x for s in SECTIONS for g in s["groups"] for x in g["questions"]}

# Uploads. NDA and contract stop a request from being submitted; the rest are optional.
DOCUMENTS: List[Dict[str, Any]] = [
    {"code": "nda", "ref": "", "name": "Signed NDA", "mandatory": True},
    {"code": "contract", "ref": "E14", "name": "Signed contract / agreement with accepted terms", "mandatory": True},
    {"code": "application_letter", "ref": "E1", "name": "Customer application / request letter on letterhead"},
    {"code": "owner_id_proof", "ref": "E5", "name": "Identity and address proof of owners / partners / directors"},
    {"code": "trade_licence", "ref": "E7", "name": "Trade or industry licences relevant to our products"},
    {"code": "audited_financials", "ref": "E8", "name": "Audited financial statements, last three years"},
    {"code": "itr", "ref": "E9", "name": "Income tax returns, last two years"},
    {"code": "bank_statements", "ref": "E10", "name": "Bank statements, last six to twelve months"},
    {"code": "premises_proof", "ref": "E12", "name": "Address proof of business premises"},
    {"code": "security_instrument", "ref": "E13", "name": "Security instrument: guarantee, deposit receipt or cheques"},
    {"code": "code_of_conduct", "ref": "E15", "name": "Signed code of conduct / anti-bribery declaration"},
    {"code": "visit_report", "ref": "E16", "name": "Premises visit report with photographs"},
    {"code": "reference_notes", "ref": "E17", "name": "Trade and supplier reference check notes"},
]
DOC_CODES = {d["code"] for d in DOCUMENTS}

# For a customer who applied online (Become a Customer), only these are left for the approver. The customer
# answers the rest about their own business in the Form Studio questionnaire.
INTERNAL = {x["id"] for x in SECTIONS[0]["groups"][0]["questions"]} | set(
    "B14 B15 B16 B25 B26 B27 B29 B30 B31 B32 B33 C2 C4 C6 C7 D5 D13 D17 D20 D22 D29 D30 D33 D37 D39".split())
INTERNAL_DOCS = {"visit_report", "reference_notes"}  # documents we write ourselves, never asked of the customer

SCORECARD = [
    ("sales_potential", "Sales", "Business potential and incremental volume", 15),
    ("sales_market", "Sales", "Market coverage, reputation and competitive position", 10),
    ("sales_infra", "Sales", "Infrastructure, people and systems", 10),
    ("sales_terms", "Sales", "Margin and acceptability of commercial terms", 5),
    ("mkt_fit", "Marketing", "Fit with priority segments and brand positioning", 10),
    ("mkt_reach", "Marketing", "Reach, visibility and promotional commitment", 5),
    ("mkt_data", "Marketing", "Willingness to share data and market intelligence", 5),
    ("fin_strength", "Finance", "Financial strength and liquidity", 15),
    ("fin_track", "Finance", "Payment track record and references", 10),
    ("fin_security", "Finance", "Security cover against proposed credit", 10),
    ("fin_compliance", "Finance", "Tax, legal and compliance status", 5),
]
OUTCOMES = [
    (80, "Qualified", "Appoint on standard terms with the recommended credit limit."),
    (65, "Qualified with conditions", "Appoint with reduced credit, added security or a review after six months."),
    (50, "Conditional", "Appoint on advance payment or full security only; re-assess after six months."),
    (0, "Not qualified", "Do not appoint; record reasons."),
]
KNOCKOUTS = {
    "tax_invalid": "Tax registration is invalid or cancelled",
    "sanctions": "The entity or its owners are on a sanctions or defaulter list",
    "licence_missing": "A mandatory trade licence is missing",
    "id_unverified": "Identity documents cannot be verified",
}


def definition() -> Dict[str, Any]:
    return {"sections": SECTIONS, "internal": sorted(INTERNAL), "internal_docs": sorted(INTERNAL_DOCS), "documents": DOCUMENTS,
            "scorecard": [{"id": i, "function": f, "criterion": c, "weight": w} for i, f, c, w in SCORECARD],
            "outcomes": [{"from": m, "name": n, "advice": a} for m, n, a in OUTCOMES],
            "knockouts": [{"id": k, "label": v} for k, v in KNOCKOUTS.items()]}


def score(scores: Dict[str, int], knockouts: Dict[str, bool]) -> Dict[str, Any]:
    """Weighted score = weight x score / 5. An outcome is given only when every criterion is scored."""
    done = [(w, scores[i]) for i, _, _, w in SCORECARD if i in scores]
    total = round(sum(w * s / 5 for w, s in done), 1)
    ko = [KNOCKOUTS[k] for k in KNOCKOUTS if knockouts.get(k)]
    out = {"total": total, "scored": len(done), "criteria": len(SCORECARD), "knockouts": ko, "outcome": None, "advice": None}
    if ko:
        out.update(outcome="Do not appoint", advice="A knock-out condition applies, whatever the score.")
    elif len(done) == len(SCORECARD):
        _, out["outcome"], out["advice"] = next(o for o in OUTCOMES if total >= o[0])
    return out


_SCHEMA_READY = False


def ensure_schema(db: Session) -> None:
    global _SCHEMA_READY
    if _SCHEMA_READY:
        return
    db.execute(text("""CREATE TABLE IF NOT EXISTS customer_qualification (
        request_id BIGINT PRIMARY KEY, answers JSON NOT NULL, scores JSON NOT NULL, knockouts JSON NOT NULL, doc_checks JSON NOT NULL,
        updated_by VARCHAR(255), updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES customer_requests(id) ON DELETE CASCADE)"""))
    # Requests that came from the public Become a Customer form (routers/customer_apply.py).
    db.execute(text("""CREATE TABLE IF NOT EXISTS customer_applications (
        request_id BIGINT PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE, ip VARCHAR(64), uploads INT NOT NULL DEFAULT 0,
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, submitted_at DATETIME, answers JSON, form_response_id INT,
        workflow_request_id INT, decided_at DATETIME, decided_by VARCHAR(255), reason TEXT,
        KEY idx_ca_started (started_at),
        FOREIGN KEY (request_id) REFERENCES customer_requests(id) ON DELETE CASCADE)"""))
    db.commit()
    _SCHEMA_READY = True


PARTS = ("answers", "scores", "knockouts", "doc_checks")


def load(db: Session, request_id: int, lock: bool = False) -> Dict[str, Any]:
    ensure_schema(db)
    row = db.execute(text("SELECT * FROM customer_qualification WHERE request_id = :id" + (" FOR UPDATE" if lock else "")), {"id": request_id}).mappings().first()
    data = {p: (json.loads(row[p]) if isinstance(row[p], (str, bytes)) else row[p]) if row else {} for p in PARTS}
    applied = db.execute(text("SELECT 1 FROM customer_applications WHERE request_id = :id"), {"id": request_id}).first()
    asked = INTERNAL if applied else set(QUESTIONS)
    data["answered"] = sum(1 for k, a in data["answers"].items() if k in asked and a.get("v"))
    data["questions"] = len(asked)
    data["result"] = score(data["scores"], data["knockouts"])
    data["updated_by"] = row["updated_by"] if row else None
    return data


def _clean(part: str, key: str, v: Any) -> Any:
    """The value to store, or None to clear it. Raises for anything that isn't part of the questionnaire."""
    bad = HTTPException(422, f"Unknown or invalid value for {key}.")
    if part == "answers":
        item = QUESTIONS.get(key)
        if not item or not (v is None or isinstance(v, dict)):
            raise bad
        val, det = (str((v or {}).get(f) or "").strip()[:4000] for f in ("v", "d"))
        if item["kind"] == "choice" and val and val not in item["options"]:
            raise bad
        return {"v": val, **({"d": det} if det and item["details"] else {})} if val or det else None
    if part == "scores":
        if key not in {i for i, *_ in SCORECARD}:
            raise bad
        if v in (None, ""):
            return None
        if isinstance(v, bool) or str(v) not in "12345" or len(str(v)) != 1:
            raise HTTPException(422, "Scores go from 1 to 5.")
        return int(v)
    if part == "knockouts":
        if key not in KNOCKOUTS:
            raise bad
        return True if v else None
    if key not in DOC_CODES or v not in (None, "", "verified", "na"):
        raise bad
    return v or None


def save(db: Session, request_id: int, patch: Dict[str, Any], user_email: str) -> Dict[str, Any]:
    """Merges only the changed items, so sales and finance can fill their parts at the same time."""
    ensure_schema(db)
    db.execute(text("INSERT IGNORE INTO customer_qualification (request_id, answers, scores, knockouts, doc_checks) VALUES (:id, '{}', '{}', '{}', '{}')"), {"id": request_id})
    cur = load(db, request_id, lock=True)
    for part in PARTS:
        for key, v in (patch.get(part) or {}).items():
            clean = _clean(part, key, v)
            if clean is None:
                cur[part].pop(key, None)
            else:
                cur[part][key] = clean
    db.execute(text("UPDATE customer_qualification SET answers = :answers, scores = :scores, knockouts = :knockouts, doc_checks = :doc_checks, updated_by = :u WHERE request_id = :id"),
               {**{p: json.dumps(cur[p]) for p in PARTS}, "u": user_email, "id": request_id})
    db.commit()
    return load(db, request_id)
