"""
Become a Customer: the public form behind the button on the login page, and the decision on it.

The customer uploads documents, then answers the questionnaire that is active in Form Studio for
`become_a_customer`, and submits. No account is needed: the browser holds a secret token that only opens that
one unsubmitted application. Submitting creates a workflow request for the approver group. An approver
completes the other tabs in Customer Master and approves or rejects, and the customer gets an email.

One-time setup (workflow, approver group, emails, form): scripts/setup_customer_onboarding.py
"""
import hashlib
import json
import os
import re
import secrets
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

import models
from database import get_db
from routers import customer_master as cm
from routers import customer_qualification as qualification
from routers.approvals import _fire_stage_notification, _run_async, record_action, send_customer_email
from routers.portal_auth import PortalUser, require_staff
from routers.requests import _build_workflow_snapshot
from schemas import ApprovalActionCreate
from workflow_snapshot import get_stage_config

public = APIRouter(prefix="/api/customer-apply", tags=["Become a Customer"])
staff = APIRouter(prefix="/api/customer-master", tags=["Customer Master Request"])

FORMSTUDIO_URL = os.environ.get("FORMSTUDIO_URL", "http://127.0.0.1:8010")
FORM_KEY = "become_a_customer"
PROCESS_KEY = "customer_onboarding"  # workflows.email_process_key of the approval workflow

# Every document read costs money (OCR and register checks) and nobody has to log in, hence the limits.
MAX_FILE = 10 * 1024 * 1024
MAX_UPLOADS = 40              # per application, all files together, replaced ones included
MAX_STARTS_PER_IP = 10        # per hour
MAX_STARTS_PER_DAY = 200      # all visitors together
KEEP_UNFINISHED_DAYS = 7

DOC_HINTS = {
    "gst_cert": "Registration certificate, form REG-06",
    "pan_cert": "PAN of the business",
    "cheque": "Cancelled cheque or bank statement showing the account name and number",
    "inc_cert": "Needed for companies and LLPs",
    "msme_cert": "If you are registered as MSME",
    "nda": "Download, sign and stamp, then upload",
    "contract": "Download, sign and stamp, then upload",
}
TEMPLATES = {"nda": "/customer-nda-sample.pdf", "contract": "/customer-contract-sample.pdf"}  # in the portal's public folder
DOC_NAMES = {"gst_cert": "GST certificate", "pan_cert": "PAN card", "cheque": "Cancelled cheque", "inc_cert": "Certificate of Incorporation",
             "msme_cert": "MSME / Udyam certificate", "nda": "Signed NDA", "contract": "Signed contract / agreement"}
CUSTOMER_DOCS = list(cm.STEP1_DOCS) + [d["code"] for d in qualification.DOCUMENTS if d["code"] not in qualification.INTERNAL_DOCS]


# ------------------------------------------------------------------ helpers
def _studio(method: str, path: str, **kw) -> httpx.Response:
    try:
        return httpx.request(method, FORMSTUDIO_URL + path, timeout=15, **kw)
    except httpx.HTTPError:
        raise HTTPException(503, "The form is not available right now. Please try again in a few minutes.")


def _active_form() -> Optional[Dict[str, Any]]:
    listing = _studio("GET", "/api/processes")
    if listing.status_code != 200:
        raise HTTPException(503, "The form is not available right now. Please try again in a few minutes.")
    found = next((p for p in listing.json() if p.get("external_key") == FORM_KEY and p.get("status") == "published"), None)
    if not found:
        return None
    detail = _studio("GET", f"/api/processes/{found['id']}")
    return detail.json() if detail.status_code == 200 else None


def _workflow(db: Session) -> Optional[models.Workflow]:
    wf = (db.query(models.Workflow).filter(models.Workflow.email_process_key == PROCESS_KEY, models.Workflow.is_active == True)  # noqa: E712
          .order_by(models.Workflow.id.desc()).first())
    return wf if wf and wf.stages else None


def _camel(form: Dict[str, Any]) -> Dict[str, Any]:
    """The shape the portal's questionnaire component already uses for suppliers."""
    def question(x):
        return {
            "questionId": x["id"], "prompt": x["prompt"], "helpText": x["help_text"], "questionType": x["question_type"],
            "isMandatory": x["is_mandatory"], "isDropdown": x["is_dropdown"], "maxLength": x["max_length"],
            "minValue": x["min_value"], "maxValue": x["max_value"], "minRows": x["min_rows"], "maxRows": x["max_rows"],
            "dependsOnQuestionId": x["depends_on_question_id"], "dependsOnOptionId": x["depends_on_option_id"],
            "options": [{"optionId": o["id"], "label": o["label"]} for o in x["options"]],
            "columns": [{"columnId": c["id"], "label": c["label"], "columnType": c["column_type"], "isRequired": c["is_required"],
                         "options": [{"optionId": o["id"], "label": o["label"]} for o in c["options"]]} for c in x["columns"]],
        }
    return {"processId": form["id"], "sections": [
        {"sectionId": s["id"], "title": s["title"], "questions": [question(x) for x in s["questions"]]} for s in form["sections"] if s["questions"]]}


def _question_ids(form: Dict[str, Any], kind: str) -> set:
    return {x["id"] for s in form["sections"] for x in s["questions"] if x["question_type"] == kind}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_application(x_application_token: str = Header(""), db: Session = Depends(get_db)) -> Dict[str, Any]:
    """The unsubmitted application this browser holds the token for."""
    qualification.ensure_schema(db)
    row = db.execute(text("SELECT a.request_id, a.uploads, r.request_no, r.status FROM customer_applications a "
                          "JOIN customer_requests r ON r.id = a.request_id WHERE a.token_hash = :h"), {"h": _hash(x_application_token)}).mappings().first()
    if not x_application_token or not row:
        raise HTTPException(401, "This application was not found. Please start again.")
    if row["status"] != "APPLYING":
        raise HTTPException(409, f"This application was already submitted. Your reference is {row['request_no']}.")
    return dict(row)


def _state(db: Session, request_id: int) -> Dict[str, Any]:
    """What the customer may see. Names and numbers from the official registers stay with us, or this would be a free lookup service."""
    data = cm.get_customer_request(request_id, db)
    docs = []
    for d in data["documents"]:
        checks = d.get("verify") or []
        check = None
        if d["doc_type"] in cm.STEP1_DOCS:
            check = "verified" if checks and all(c.get("verified") for c in checks) else "unclear"
        docs.append({"id": d["id"], "type": d["doc_type"], "name": d["file_name"], "check": check})
    missing = [i["field"][4:] for i in data["validation_issues"] if i["field"].startswith("doc_")]
    return {"documents": docs, "missing": missing, "gst_registered": data.get("gst_reg_type") != "UNREG"}


# ------------------------------------------------------------------ public form
@public.get("/form")
def get_form(db: Session = Depends(get_db)):
    """Documents and questions to show. `open` is false when no customer questionnaire is active."""
    form = _active_form()
    if not form or not _workflow(db):
        return {"open": False}
    names = {d["code"]: d["name"] for d in qualification.DOCUMENTS}
    return {"open": True, "questionnaire": _camel(form),
            "documents": [{"code": c, "name": DOC_NAMES.get(c) or names[c], "hint": DOC_HINTS.get(c, ""),
                           "template": TEMPLATES.get(c), "main": c in DOC_NAMES, "multiple": c not in cm.STEP1_DOCS} for c in CUSTOMER_DOCS]}


@public.post("/start")
def start(request: Request, db: Session = Depends(get_db)):
    qualification.ensure_schema(db)
    cm.ensure_extra_columns(db)
    if not _active_form() or not _workflow(db):
        raise HTTPException(409, "We are not taking new customer applications at the moment.")
    ip = (request.client.host if request.client else "")[:64]
    recent = db.execute(text("SELECT COUNT(*) AS day_all, COALESCE(SUM(ip = :ip AND started_at > NOW() - INTERVAL 1 HOUR), 0) AS hour_ip "
                             "FROM customer_applications WHERE started_at > NOW() - INTERVAL 1 DAY"), {"ip": ip}).mappings().first()
    if recent["hour_ip"] >= MAX_STARTS_PER_IP or recent["day_all"] >= MAX_STARTS_PER_DAY:
        raise HTTPException(429, "Too many applications were started. Please try again later.")

    old = db.execute(text("SELECT r.id FROM customer_requests r JOIN customer_applications a ON a.request_id = r.id "
                          "WHERE r.status = 'APPLYING' AND a.started_at < NOW() - INTERVAL :d DAY LIMIT 20"), {"d": KEEP_UNFINISHED_DAYS}).scalars().all()
    for request_id in old:
        cm.delete_customer_request(request_id, True, db)

    token = secrets.token_urlsafe(32)
    for attempt in range(5):
        try:
            made = cm.new_request(db, "APPLYING", "Customer (online)")
            db.execute(text("INSERT INTO customer_applications (request_id, token_hash, ip) VALUES (:id, :h, :ip)"), {"id": made["id"], "h": _hash(token), "ip": ip})
            db.commit()
            return {"token": token, **_state(db, made["id"])}
        except (IntegrityError, OperationalError):  # two people started at the same moment and got the same number
            db.rollback()
    raise HTTPException(503, "Please try again in a moment.")


@public.get("/application")
def get_application(app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    return _state(db, app["request_id"])


class GstChoice(BaseModel):
    registered: bool


@public.put("/gst")
def set_gst(choice: GstChoice, app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    """Customers without a GST registration don't need the certificate."""
    db.execute(text("UPDATE customer_requests SET gst_reg_type = :t WHERE id = :id"), {"t": None if choice.registered else "UNREG", "id": app["request_id"]})
    db.commit()
    return _state(db, app["request_id"])


async def _take_upload(db: Session, request_id: int, file: UploadFile) -> None:
    if (file.size or 0) > MAX_FILE:
        raise HTTPException(413, "The file is larger than 10 MB.")
    file.filename = (file.filename or "document")[-200:]
    counted = db.execute(text("UPDATE customer_applications SET uploads = uploads + 1 WHERE request_id = :id AND uploads < :m"), {"id": request_id, "m": MAX_UPLOADS}).rowcount
    db.commit()
    if not counted:
        raise HTTPException(429, "You have reached the number of files for one application.")


@public.post("/documents/{doc_type}")
async def upload_document(doc_type: str, file: UploadFile = File(...), app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    if doc_type not in CUSTOMER_DOCS:
        raise HTTPException(400, "Unknown document type")
    await _take_upload(db, app["request_id"], file)
    await cm.upload_customer_document(app["request_id"], doc_type, file, db)
    return await run_in_threadpool(_state, db, app["request_id"])


@public.delete("/documents/{doc_id}")
def delete_document(doc_id: int, app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    cm.delete_customer_document(app["request_id"], doc_id, db)
    return _state(db, app["request_id"])


@public.post("/question-file/{question_id}")
async def upload_question_file(question_id: int, file: UploadFile = File(...), app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    """For file questions in the questionnaire. Kept with the other documents, as question_<id>."""
    form = await run_in_threadpool(_active_form)
    if not form or question_id not in _question_ids(form, "file_upload"):
        raise HTTPException(400, "This question does not take a file.")
    await _take_upload(db, app["request_id"], file)
    name = cm.store_question_file(db, app["request_id"], f"question_{question_id}", await file.read(), file.filename)
    return {"fileName": name}


class AnswerIn(BaseModel):
    questionId: int
    textValue: Optional[str] = Field(None, max_length=5000)
    optionIds: List[int] = Field(default_factory=list, max_length=100)
    rows: List[Dict[str, str]] = Field(default_factory=list, max_length=100)


class SubmitIn(BaseModel):
    processId: int
    contact_person: str = Field(max_length=200)
    email: str = Field(max_length=200)
    mobile: str = Field(max_length=40)
    phone: str = Field("", max_length=40)
    declaration: bool = False
    answers: List[AnswerIn] = Field(default_factory=list, max_length=300)


def _contact(p: SubmitIn) -> Dict[str, str]:
    out = {"contact_person": " ".join(p.contact_person.split()), "email": p.email.strip().lower(), "mobile": re.sub(r"[\s()-]", "", p.mobile), "phone": re.sub(r"[\s()-]", "", p.phone)}
    errors = {}
    # The name is repeated in our email, so nothing that could be a link.
    if not 2 <= len(out["contact_person"]) <= 40 or re.search(r"[<>/\\:@{}]|www\.", out["contact_person"], re.I):
        errors["contact_person"] = "Enter your name, up to 40 characters."
    if len(out["email"]) > 100 or not re.fullmatch(r"[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}", out["email"]):
        errors["email"] = "Enter a valid email address."
    if not re.fullmatch(r"\+?\d{10,15}", out["mobile"]):
        errors["mobile"] = "Enter a valid mobile number."
    if out["phone"] and not re.fullmatch(r"\+?\d{6,15}", out["phone"]):
        errors["phone"] = "Enter a valid phone number."
    if not p.declaration:
        errors["declaration"] = "Please confirm before submitting."
    if errors:
        raise HTTPException(422, {"message": "Please check the marked fields.", "fields": errors})
    return out


def _readable(form: Dict[str, Any], response: Dict[str, Any], files: Dict[int, list]) -> List[Dict[str, Any]]:
    """The answers with their questions, as they were that day. Later changes to the form don't touch them."""
    given = {a["question_id"]: a for a in response["answers"]}
    out = []
    for s in form["sections"]:
        items = []
        for x in s["questions"]:
            a = given.get(x["id"]) or {}
            item = {"q": x["prompt"]}
            if files.get(x["id"]) and a.get("text_value"):
                item["files"] = files[x["id"]]
            elif a.get("rows"):
                item["columns"], item["rows"] = a["column_labels"], a["rows"]
            else:
                item["a"] = a.get("text_value") or ", ".join(a.get("selected_labels") or [])
            if item.get("a") or item.get("rows") or item.get("files"):
                items.append(item)
        if items:
            out.append({"title": s["title"], "items": items})
    return out


def _start_workflow(db: Session, wf: models.Workflow, request_id: int, request_no: str, customer: str) -> models.WorkflowRequest:
    owner = _admin_user_id(db)
    now = datetime.utcnow()
    stages = sorted(wf.stages, key=lambda s: s.order)
    first = stages[0]
    req = models.WorkflowRequest(
        title=f"Customer application {request_no}: {customer}"[:300], description="Submitted by the customer on the Become a Customer page.",
        document_type="customer", request_type="customer_application",
        request_metadata={"customer_request_id": request_id, "request_no": request_no, "customer": customer},
        workflow_id=wf.id, submitter_id=owner, current_stage=first.order, workflow_snapshot=_build_workflow_snapshot(wf))
    db.add(req)
    db.flush()
    for s in stages:
        started = s is first or (first.parallel_group is not None and s.parallel_group == first.parallel_group)
        db.add(models.RequestStage(request_id=req.id, stage_id=s.id, stage_order=s.order, status=models.RequestStatus.pending,
                                   started_at=now if started else None, sla_deadline=now + timedelta(hours=s.sla_hours or 48) if started else None))
    db.add(models.ActivityLog(request_id=req.id, user_id=owner, action="submitted", detail=f"{request_no} submitted online by the customer"))
    db.flush()
    return req


def _admin_user_id(db: Session) -> int:
    """The workflow tables need a user: the administrator's, for the customer (no account) and for the main admin login."""
    uid = db.execute(text("SELECT MIN(user_id) FROM user_details WHERE user_type = 'SUPER_ADMIN'")).scalar()
    if not uid:
        raise HTTPException(503, "Not available right now. Please try again later.")
    return uid


@public.post("/submit")
def submit(payload: SubmitIn, app: Dict = Depends(current_application), db: Session = Depends(get_db)):
    contact = _contact(payload)
    rid = app["request_id"]
    # A second click waits here, and then finds the application submitted.
    if db.execute(text("SELECT status FROM customer_requests WHERE id = :id FOR UPDATE"), {"id": rid}).scalar() != "APPLYING":
        raise HTTPException(409, f"This application was already submitted. Your reference is {app['request_no']}.")
    form, wf = _active_form(), _workflow(db)
    if not form or not wf:
        raise HTTPException(409, "We are not taking new customer applications at the moment.")
    if form["id"] != payload.processId:
        raise HTTPException(409, "The questionnaire has changed since you opened it. Please reload the page.")
    data = cm.get_customer_request(rid, db)
    missing = [i for i in data["validation_issues"] if i["field"].startswith("doc_")]
    if missing:
        raise HTTPException(422, {"message": "Some documents are still missing: " + "; ".join(i["message"] for i in missing), "documents": [i["field"][4:] for i in missing]})

    files: Dict[int, list] = {}
    for d in data["documents"]:
        if d["doc_type"].startswith("question_"):
            files.setdefault(int(d["doc_type"][9:]), []).append({"id": d["id"], "name": d["file_name"]})
    file_questions = _question_ids(form, "file_upload")
    answers = [{"question_id": a.questionId, "text_value": a.textValue, "option_ids": a.optionIds, "rows": a.rows} for a in payload.answers if a.questionId not in file_questions]
    answers += [{"question_id": q, "text_value": ", ".join(f["name"] for f in files[q])} for q in file_questions if files.get(q)]

    customer = data.get("name1") or contact["contact_person"]
    res = _studio("POST", f"/api/processes/{form['id']}/responses", json={
        "respondent_name": customer, "respondent_email": contact["email"], "answers": answers})
    if res.status_code == 422:
        detail = res.json().get("detail")
        errors = detail.get("errors", {}) if isinstance(detail, dict) else {}
        raise HTTPException(422, {"message": errors.get("form") or "Some answers still need attention.", "questions": errors})
    if res.status_code >= 300:
        raise HTTPException(503, "Your answers could not be saved. Please try again in a few minutes.")
    response = res.json()

    try:
        req = _start_workflow(db, wf, rid, app["request_no"], customer)
        db.execute(text("UPDATE customer_requests SET status = 'REVIEW', submitted_at = NOW(), updated_at = NOW(), contact_person = :contact_person, "
                        "email = :email, mobile = :mobile, phone = :phone WHERE id = :id"), {**contact, "phone": contact["phone"] or None, "id": rid})
        db.execute(text("UPDATE customer_applications SET submitted_at = NOW(), answers = :a, form_response_id = :f, workflow_request_id = :w WHERE request_id = :id"),
                   {"a": json.dumps(_readable(form, response, files)), "f": response["id"], "w": req.id, "id": rid})
        _audit(db, rid, "SUBMITTED", {"workflow_request": req.id}, "Customer (online)")
        db.commit()
    except Exception:
        db.rollback()
        _studio("DELETE", f"/api/responses/{response['id']}")  # or a second try would count twice
        raise

    # It is saved. Trouble with an email must not tell the customer otherwise.
    try:
        _run_async(send_customer_email("CUST.1", contact["email"], {"contact_person": contact["contact_person"], "request_no": app["request_no"], "customer": customer}))
        for stage in req.stages:
            if stage.started_at:
                _fire_stage_notification(db, req, stage, get_stage_config(db, req, stage.stage_order, stage.stage_id))
    except Exception as e:
        print(f"[customer-apply] emails for {app['request_no']} failed: {e.__class__.__name__}: {e}")
    return {"request_no": app["request_no"], "email": contact["email"]}


# ------------------------------------------------------------------ decision, in Customer Master
def _audit(db: Session, request_id: int, action: str, detail: Dict[str, Any], actor: str) -> None:
    db.execute(text("INSERT INTO customer_request_audit (request_id, action, detail, actor) VALUES (:id, :a, :d, :who)"),
               {"id": request_id, "a": action, "d": json.dumps(detail), "who": actor[:100]})


class DecisionIn(BaseModel):
    decision: str  # approved | rejected
    reason: str = Field("", max_length=2000)


@staff.post("/requests/{id}/decision")
def decide(id: int, payload: DecisionIn, user: PortalUser = Depends(require_staff), db: Session = Depends(get_db)):
    """Only a member of the approver group (or an administrator) can decide, and only a complete record can be approved."""
    reason = payload.reason.strip()
    if payload.decision not in ("approved", "rejected"):
        raise HTTPException(400, "Choose approve or reject.")
    if payload.decision == "rejected" and not reason:
        raise HTTPException(422, "Give a reason. The customer will see it in the email.")
    status = db.execute(text("SELECT status FROM customer_requests WHERE id = :id FOR UPDATE"), {"id": id}).scalar()
    app = cm.application_of(db, id)
    if status is None or not app:
        raise HTTPException(404, "Customer application not found")
    if status != "REVIEW":
        raise HTTPException(400, "This application was already decided.")
    data = cm.get_customer_request(id, db)
    if payload.decision == "approved" and data["validation_issues"]:
        raise HTTPException(422, {"message": f"{len(data['validation_issues'])} items must be completed before approval.", "issues": data["validation_issues"]})

    req = db.query(models.WorkflowRequest).filter(models.WorkflowRequest.id == app["workflow_request_id"]).first()
    uid = _admin_user_id(db) if user.role == "admin" else user.user_id
    actor = db.query(models.User).filter(models.User.id == uid).first()
    if not req or not actor:
        raise HTTPException(409, "The approval for this application no longer exists.")
    record_action(db, req, actor, ApprovalActionCreate(request_id=req.id, decision=payload.decision, comment=reason or None))

    final = {"approved": "APPROVED", "rejected": "REJECTED"}.get(req.status.value)  # None: another stage still has to approve
    _audit(db, id, final or "STAGE_" + payload.decision.upper(), {"reason": reason}, user.email)
    if final:
        db.execute(text("UPDATE customer_requests SET status = :s, updated_at = NOW() WHERE id = :id"), {"s": final, "id": id})
        db.execute(text("UPDATE customer_applications SET decided_at = NOW(), decided_by = :u, reason = :r WHERE request_id = :id"), {"u": user.name, "r": reason or None, "id": id})
    db.commit()
    if final:
        _run_async(send_customer_email("CUST.3" if final == "APPROVED" else "CUST.4", data["email"], {
            "contact_person": data["contact_person"] or "Customer", "request_no": data["request_no"], "customer": data["name1"] or data["contact_person"], "reason": reason}))
    return {"status": final or status}
