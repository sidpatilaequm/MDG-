"""
Become a Customer, end to end. Same MySQL as test_mdg_updates.py, plus a running Form Studio (FORMSTUDIO_URL).
OCR, the registers and SMTP are replaced; everything else is real.
"""
import io
import time

import pytest

from test_mdg_updates import ADMIN, EMP, VEND, H, customer_master, eng, main, portal_auth, FakeBackend, sql  # (also skips without MySQL)
from fastapi.testclient import TestClient
from routers import customer_apply
from scripts import setup_customer_onboarding as setup

PDF = b"%PDF-1.4 test"
GSTIN = "29AAKCL1234F1Z" + customer_master.compute_gstin_check_digit("29AAKCL1234F1Z")
MAILS = []


def fake_analysis(db, rid, doc_type, content, filename):
    fills = {"gst_cert": {"name1": "Lakshmi Traders", "search_term": "LAKSHMI", "gstin": GSTIN, "pan": GSTIN[2:12], "region": "29", "gst_reg_type": "REG",
                          "constitution": "Proprietorship", "street": "1 MG Road", "city": "Bengaluru", "postal_code": "560001"}}.get(doc_type, {})
    return {"ocr": {}, "checks": [{"title": "x", "summary": "SECRET OWNER NAME", "verified": doc_type != "cheque"}], "fills": fills}


@pytest.fixture(scope="module")
def c():
    portal_auth.httpx = FakeBackend
    customer_master._analyze_step1_document = fake_analysis

    async def fake_send(to, subject, html_body, text_body="", attachments=None, from_name=None):
        MAILS.append((to[0], subject, html_body, from_name))
        return True
    from services import email_templates
    email_templates.notification_service.send_email = fake_send

    with eng.begin() as con:
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=0")
        for t in ("customer_applications", "customer_documents", "customer_qualification", "customer_requests", "approval_actions", "request_stages", "workflow_requests", "workflow_stages",
                  "workflows", "approver_group_members", "approver_groups", "email_templates", "employee", "user_authentication", "user_details", "super_admin"):
            con.exec_driver_sql(f"DELETE FROM {t}")
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=1")
    sql("INSERT INTO super_admin (super_admin_id,email,password,is_active) VALUES (1,'admin@x.in','x',1)")
    sql("INSERT INTO user_details (user_id,email,password,user_type,is_active,super_admin_id) VALUES (2,'shadow@internal','x','SUPER_ADMIN',1,1),(10,'emp@x.in','x','EMPLOYEE',1,1),(11,'vendor@x.in','x','VENDOR',1,1)")
    sql("INSERT IGNORE INTO `authorization` (auth_id,auth_key,auth_name) VALUES (5,'employee','Employee')")
    with TestClient(main.app) as client:
        assert client.get("/api/customer-apply/form").json() == {"open": False}
        assert client.post("/api/customer-apply/start").status_code == 409
        for _ in range(2):  # running the setup again must change nothing
            db = setup.SessionLocal()
            setup.setup_workflow(db, setup.setup_account(db, "boss@x.in", "Boss Person"))
            setup.setup_emails(db)
            db.commit(); db.close()
            setup.setup_form()
        yield client


def up(c, T, code, data=PDF):
    return c.post(f"/api/customer-apply/documents/{code}", headers=T, files={"file": ("a.html", io.BytesIO(data), "text/html")})


def begin(c):
    r = c.post("/api/customer-apply/start")
    assert r.status_code == 200, r.text
    return {"X-Application-Token": r.json()["token"]}


def filled(form, skip=()):
    out = []
    for s in form["questionnaire"]["sections"]:
        for q in s["questions"]:
            if not q["isMandatory"] or q["dependsOnQuestionId"] or q["prompt"] in skip: continue
            a = {"questionId": q["questionId"]}
            if q["questionType"] == "short_text": a["textValue"] = "Something"
            elif q["questionType"] == "table": a["rows"] = [{str(q["columns"][0]["columnId"]): "Asha"}]
            else: a["optionIds"] = [q["options"][-1]["optionId"]]
            out.append(a)
    return {"processId": form["questionnaire"]["processId"], "contact_person": "Asha Rao", "email": "Asha@Customer.in", "mobile": "+91 98450 12345", "declaration": True, "answers": out}


def apply(c):
    T = begin(c)
    for d in ("gst_cert", "pan_cert", "cheque", "nda", "contract"):
        assert up(c, T, d).status_code == 200
    r = c.post("/api/customer-apply/submit", headers=T, json=filled(c.get("/api/customer-apply/form").json()))
    assert r.status_code == 200, r.text
    return T, sql("SELECT id FROM customer_requests WHERE request_no = :n", n=r.json()["request_no"])[0]["id"]


def wait_mail(subject_part, to):
    for _ in range(50):
        hit = [m for m in MAILS if subject_part in m[1] and m[0] == to]
        if hit: return hit[-1]
        time.sleep(0.1)
    raise AssertionError(f"no mail '{subject_part}' to {to}: {[(m[0], m[1]) for m in MAILS]}")


def test_public_form(c):
    form = c.get("/api/customer-apply/form").json()
    codes = [d["code"] for d in form["documents"]]
    assert form["open"] and "visit_report" not in codes and codes[:2] == ["gst_cert", "pan_cert"]
    assert c.get("/api/customer-apply/application").status_code == 401
    assert c.get("/api/customer-apply/application", headers={"X-Application-Token": "guess"}).status_code == 401
    T = begin(c)
    assert set(c.get("/api/customer-apply/application", headers=T).json()["missing"]) == {"gst_cert", "pan_cert", "cheque", "nda", "contract"}
    assert "gst_cert" not in c.put("/api/customer-apply/gst", headers=T, json={"registered": False}).json()["missing"]
    assert "gst_cert" in c.put("/api/customer-apply/gst", headers=T, json={"registered": True}).json()["missing"]
    assert up(c, T, "visit_report").status_code == 400
    assert up(c, T, "nda", b"<script>").status_code == 400
    r = up(c, T, "gst_cert")
    assert "SECRET" not in r.text and GSTIN not in r.text and "Lakshmi" not in r.text  # no free look-ups
    assert r.json()["documents"][0]["check"] == "verified"
    assert up(c, T, "cheque").json()["documents"][-1]["check"] == "unclear"
    nda = [d for d in up(c, T, "nda").json()["documents"] if d["type"] == "nda"][0]
    assert sql("SELECT content_type FROM customer_documents WHERE id = :i", i=nda["id"])[0]["content_type"] == "application/pdf"
    other = begin(c)
    c.delete(f"/api/customer-apply/documents/{nda['id']}", headers=other)  # someone else's
    assert "nda" not in c.get("/api/customer-apply/application", headers=T).json()["missing"]
    assert "nda" in c.delete(f"/api/customer-apply/documents/{nda['id']}", headers=T).json()["missing"]
    # staff don't see unfinished applications
    assert c.get("/api/customer-master/requests", headers=EMP).json() == []
    # incomplete
    r = c.post("/api/customer-apply/submit", headers=T, json=filled(form))
    assert r.status_code == 422 and "nda" in r.json()["detail"]["documents"]
    for d in ("pan_cert", "nda", "contract"): up(c, T, d)
    bad = {**filled(form), "email": "x", "declaration": False, "contact_person": "http://evil.in"}
    assert set(c.post("/api/customer-apply/submit", headers=T, json=bad).json()["detail"]["fields"]) == {"email", "declaration", "contact_person"}
    r = c.post("/api/customer-apply/submit", headers=T, json=filled(form, skip=("Areas or markets you cover",)))
    assert r.status_code == 422 and len(r.json()["detail"]["questions"]) == 1
    assert sql("SELECT COUNT(*) n FROM workflow_requests")[0]["n"] == 0


def test_limits(c):
    T = begin(c)
    sql("UPDATE customer_applications SET uploads = :m", m=customer_apply.MAX_UPLOADS)
    assert up(c, T, "nda").status_code == 429
    old = sql("SELECT MAX(request_id) i FROM customer_applications")[0]["i"]
    sql("UPDATE customer_applications SET started_at = NOW() - INTERVAL 8 DAY WHERE request_id = :i", i=old)
    begin(c)
    assert not sql("SELECT 1 FROM customer_requests WHERE id = :i", i=old)  # unfinished ones are cleaned up
    while c.post("/api/customer-apply/start").status_code == 200: pass
    assert c.post("/api/customer-apply/start").status_code == 429
    sql("DELETE FROM customer_requests WHERE status = 'APPLYING'")


def test_approve(c):
    BOSS = H("boss@x.in")
    T, rid = apply(c)
    assert wait_mail("We received", "asha@customer.in")[3] == "Aequm India Private Limited"
    m = wait_mail("Lakshmi Traders", "boss@x.in")
    assert "/action/" not in m[2] and "Supplier Portal" not in m[2]
    # the token is worthless after submitting
    assert c.get("/api/customer-apply/application", headers=T).status_code == 409 and up(c, T, "nda").status_code == 409
    d = c.get(f"/api/customer-master/requests/{rid}", headers=BOSS).json()
    assert d["status"] == "REVIEW" and d["mobile"] == "+919845012345" and d["validation_issues"] == []
    assert d["application"]["answers"][0]["items"][0] == {"q": "When was the business established?", "a": "Something"}
    assert d["qualification"]["questions"] == len(customer_master.qualification.INTERNAL) and "token_hash" not in d["application"]
    wid = d["application"]["workflow_request_id"]
    # only Customer Master can decide, with a login, by a member of the group
    url = f"/api/customer-master/requests/{rid}/decision"
    assert c.post(f"/api/requests/action/{wid}?action=approved&user_id=2", headers=ADMIN).status_code == 400
    assert c.post("/api/approvals/?user_id=2", json={"request_id": wid, "decision": "approved"}, headers=ADMIN).status_code == 400
    assert c.patch(f"/api/requests/{wid}/cancel?user_id=2", headers=ADMIN).status_code == 400
    assert c.post(url, json={"decision": "approved"}).status_code == 401
    assert c.post(url, json={"decision": "approved"}, headers=VEND).status_code == 403
    assert c.post(url, json={"decision": "approved"}, headers=EMP).status_code == 403
    assert c.post(f"/api/customer-master/requests/{rid}/status", json={"status": "APPROVED"}, headers=BOSS).status_code == 400
    assert c.post(f"/api/customer-master/requests/{rid}/submit", headers=BOSS).status_code == 400
    # the approver completes the record; it can't be approved while something is missing
    put = lambda general: c.put(f"/api/customer-master/requests/{rid}", json={"general": general}, headers=BOSS).status_code
    assert put({"street": ""}) == 200
    assert c.post(url, json={"decision": "approved"}, headers=BOSS).status_code == 422
    assert put({"street": "1 MG Road"}) == 200
    assert c.put(f"/api/customer-master/requests/{rid}/qualification", json={"answers": {"H1": {"v": "Ravi"}}}, headers=BOSS).json()["answered"] == 1
    r = c.post(url, json={"decision": "approved"}, headers=BOSS)
    assert r.status_code == 200 and r.json()["status"] == "APPROVED", r.text
    wait_mail("is approved", "asha@customer.in")
    assert sql("SELECT status FROM workflow_requests WHERE id = :i", i=wid)[0]["status"] == "approved"
    assert c.post(url, json={"decision": "rejected", "reason": "x"}, headers=BOSS).status_code == 400
    assert put({"street": "2"}) == 400
    assert c.post(f"/api/customer-master/requests/{rid}/status", json={"status": "CREATED_IN_SAP", "sap_bp_number": "200"}, headers=BOSS).status_code == 200


def test_reject_and_duplicates(c):
    MAILS.clear()
    T, rid = apply(c)
    d = c.get(f"/api/customer-master/requests/{rid}", headers=ADMIN).json()
    assert [x["status"] for x in d["application"]["duplicates"]] == ["CREATED_IN_SAP"]
    url = f"/api/customer-master/requests/{rid}/decision"
    assert c.post(url, json={"decision": "rejected"}, headers=ADMIN).status_code == 422
    assert c.post(url, json={"decision": "rejected", "reason": "Cheque <b>unreadable</b>"}, headers=ADMIN).json()["status"] == "REJECTED"
    assert "Cheque &lt;b&gt;unreadable" in wait_mail("Your application CMR", "asha@customer.in")[2]
    assert c.put(f"/api/customer-master/requests/{rid}", json={"general": {"street": "x"}}, headers=ADMIN).status_code == 400


def test_delete_closes_approval(c):
    T, rid = apply(c)
    wid = sql("SELECT workflow_request_id w FROM customer_applications WHERE request_id = :i", i=rid)[0]["w"]
    assert c.delete(f"/api/customer-master/requests/{rid}?force=true", headers=ADMIN).status_code == 200
    assert sql("SELECT status FROM workflow_requests WHERE id = :i", i=wid)[0]["status"] == "cancelled"


def test_staff_requests_unchanged(c):
    rid = c.post("/api/customer-master/requests", headers=EMP).json()["id"]
    d = c.get(f"/api/customer-master/requests/{rid}", headers=EMP).json()
    assert d["status"] == "DRAFT" and d["application"] is None and d["qualification"]["questions"] == len(customer_master.qualification.QUESTIONS)
    assert c.put(f"/api/customer-master/requests/{rid}", json={"general": {"name1": "X"}}, headers=EMP).status_code == 200
    assert c.post(f"/api/customer-master/requests/{rid}/decision", json={"decision": "approved"}, headers=ADMIN).status_code == 404
    assert c.post(f"/api/customer-master/requests/{rid}/status", json={"status": "APPROVED"}, headers=EMP).status_code == 200
