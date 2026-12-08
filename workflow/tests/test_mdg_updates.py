"""
Login guard, transport, hierarchies, packing and customer qualification, against a real MySQL with this
server's table structure (the code uses MySQL-only SQL, so SQLite won't do).

  DATABASE_URL=mysql+pymysql://user:pw@127.0.0.1:3399/vendorportal_db DB_SCHEMA=vendorportal_db pytest tests/test_mdg_updates.py --noconftest
"""
import base64
import json
import os
import sys
import tempfile
from datetime import date, timedelta

import pytest

if not os.environ.get("DATABASE_URL", "").startswith("mysql"):
    pytest.skip("needs a MySQL test database", allow_module_level=True)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("SECRET_KEY", "test")
_mk = os.makedirs
os.makedirs = lambda p, *a, **k: None if str(p).startswith("/opt/") else _mk(p, *a, **k)

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
import main  # noqa: E402
from routers import customer_master, material_extras, portal_auth  # noqa: E402

customer_master.UPLOAD_BASE = tempfile.mkdtemp()
eng = create_engine(os.environ["DATABASE_URL"])


def sql(q, **p):
    with eng.begin() as c:
        r = c.execute(text(q), p)
        return r.mappings().all() if r.returns_rows else r.rowcount


def token(email, sig="good"):
    return "h." + base64.urlsafe_b64encode(json.dumps({"sub": email}).encode()).decode().rstrip("=") + "." + sig


class FakeBackend:  # stands in for backend_java: accepts only tokens with a valid signature
    HTTPError = portal_auth.httpx.HTTPError

    @staticmethod
    def get(url, headers=None, timeout=None):
        class R: status_code = 200 if headers["Authorization"].endswith(".good") else 403
        return R


def H(email, sig="good"):
    return {"Authorization": "Bearer " + token(email, sig)}


ADMIN, EMP, VEND = H("admin@x.in"), H("emp@x.in"), H("vendor@x.in")


@pytest.fixture(scope="module")
def c():
    portal_auth.httpx = FakeBackend
    for t in ("freight_rates", "transporter_availability", "transporter_loads", "transporters", "transport_pins", "customer_qualification",
              "sku_hierarchies", "material_hierarchies", "sku_packing", "customer_documents", "customer_requests", "sku_view_status", "skus", "user_authentication"):
        try: sql(f"DELETE FROM {t}")
        except Exception: pass
    sql("SET FOREIGN_KEY_CHECKS=0"); sql("DELETE FROM user_details"); sql("DELETE FROM super_admin")
    sql("INSERT INTO super_admin (super_admin_id,email,password,is_active) VALUES (1,'admin@x.in','x',1)")
    for i, (e, t, a) in enumerate([("emp@x.in", "EMPLOYEE", 1), ("vendor@x.in", "VENDOR", 1), ("gone@x.in", "EMPLOYEE", 0)], 10):
        sql("INSERT INTO user_details (user_id,email,password,user_type,is_active,super_admin_id) VALUES (:i,:e,'x',:t,:a,1)", i=i, e=e, t=t, a=a)
    sql("INSERT IGNORE INTO `authorization` (auth_id,auth_key,auth_name) VALUES (2,'vendor','Vendor')")
    # a material from before the two steps existed, with Basic finished
    sql("DELETE FROM view_routing WHERE view_id IN ('hierarchy','packing')")
    sql("INSERT INTO skus (matnr,status) VALUES ('1','In review'),('2','Approved')")
    sql("INSERT INTO sku_basic (matnr,maktx,meins) VALUES ('1','Old','EA'),('2','Live','EA')")
    sql("INSERT INTO sku_view_status (matnr,view_id,status) VALUES ('1','basic','Done'),('1','content','To do'),('1','warehouse','Not started'),('2','basic','Done'),('2','warehouse','Done')")
    material_extras._SCHEMA_READY = False
    with TestClient(main.app) as client:
        yield client


def test_login_guard(c):
    assert c.get("/api/customer-master/meta").status_code == 200  # deploy health check
    for url in ("/api/customer-master/requests", "/api/customer-master/pincode/560037", "/api/skus", "/api/material-hierarchies", "/api/transport/transporters", "/api/transport/me"):
        assert c.get(url).status_code == 401, url
        assert c.get(url, headers=H("admin@x.in", "forged")).status_code == 401, url
        assert c.get(url, headers=ADMIN).status_code == 200, url
    for url in ("/api/customer-master/requests", "/api/skus", "/api/transport/rates"):
        assert c.get(url, headers=EMP).status_code == 200
        assert c.get(url, headers=VEND).status_code == 403
    assert c.get("/api/skus", headers=H("gone@x.in")).status_code == 401
    assert c.post("/api/transport/transporters", headers=EMP, json={}).status_code == 403


def test_transport_flow(c):
    T = {"name": "Road One", "email": "One@Road.in", "pin_ranges": "560001-560100, 411001", "priority": 2, "sap_vendor": "2100000"}
    assert c.post("/api/transport/transporters", headers=ADMIN, json={**T, "pin_ranges": "56-57"}).status_code == 422
    one = c.post("/api/transport/transporters", headers=ADMIN, json=T).json()["id"]
    two = c.post("/api/transport/transporters", headers=ADMIN, json={**T, "name": "Road Two", "email": "two@road.in", "priority": 1}).json()["id"]
    assert c.post("/api/transport/transporters", headers=ADMIN, json=T).status_code == 409
    # logins: never over somebody else's account
    steal = c.post("/api/transport/transporters", headers=ADMIN, json={**T, "name": "X", "email": "emp@x.in", "pin_ranges": "999999"}).json()["id"]
    assert c.post(f"/api/transport/transporters/{steal}/password", headers=ADMIN, json={"password": "longenough1"}).status_code == 409
    assert sql("SELECT password FROM user_details WHERE email='emp@x.in'")[0]["password"] == "x"
    c.delete(f"/api/transport/transporters/{steal}", headers=ADMIN)
    assert sql("SELECT is_active+0 a FROM user_details WHERE email='emp@x.in'")[0]["a"] == 1
    assert c.post(f"/api/transport/transporters/{one}/password", headers=ADMIN, json={"password": "short"}).status_code == 422
    for t in (one, two):
        assert c.post(f"/api/transport/transporters/{t}/password", headers=ADMIN, json={"password": "longenough1"}).json()["created"]
    import bcrypt
    u = sql("SELECT * FROM user_details WHERE email='one@road.in'")[0]
    assert u["user_type"] == "VENDOR" and bcrypt.checkpw(b"longenough1", u["password"].encode())
    A, B = H("one@road.in"), H("two@road.in")
    assert c.get("/api/transport/me", headers=A).json()["transporter"]["name"] == "Road One"
    assert c.get("/api/transport/me", headers=VEND).json()["transporter"] is None
    assert c.get("/api/transport/my/loads", headers=VEND).status_code == 403
    assert c.get("/api/transport/rates", headers=A).status_code == 403  # can't see competitors' rates
    d0, d1 = date.today().isoformat(), (date.today() + timedelta(days=30)).isoformat()
    R = {"pin_from": "560001", "pin_to": "560099", "truck_load": "9 MT", "basis": "Per trip", "rate": "4500", "valid_from": d0, "valid_to": d1}
    assert c.post("/api/transport/my/rates", headers=A, json=R).status_code == 422  # no such load yet
    L = {"name": "9 MT", "body": "Closed body", "capacity_mt": "9"}
    assert c.post("/api/transport/my/loads", headers=A, json=L).status_code == 201
    assert c.post("/api/transport/my/loads", headers=A, json=L).status_code == 409
    assert c.post("/api/transport/my/rates", headers=A, json={**R, "rate": "0"}).status_code == 422
    assert c.post("/api/transport/my/rates", headers=A, json={**R, "approval": "approved"}).status_code == 201
    r = c.get("/api/transport/my/rates", headers=A).json()[0]
    assert r["approval"] == "pending"
    assert c.delete(f"/api/transport/my/rates/{r['id']}", headers=B).status_code == 409  # not theirs
    assert c.post("/api/transport/my/availability", headers=A, json={"load_name": "9 MT", "truck_count": 3, "from_pin": "560001", "date_from": d0, "date_to": d1}).status_code == 201
    assert len(c.get("/api/transport/availability", headers=EMP).json()) == 1
    assert c.delete(f"/api/transport/my/loads/{c.get('/api/transport/my/loads', headers=A).json()[0]['id']}", headers=A).status_code == 409
    # only approved rates count for a PIN; best priority first
    info = c.get("/api/transport/for-pin/560037", headers=EMP).json()
    assert [t["name"] for t in info["transporters"]] == ["Road Two", "Road One"] and info["transporters"][1]["rates"] == []
    assert c.post(f"/api/transport/rates/{r['id']}/approve", headers=EMP).status_code == 403
    assert c.post(f"/api/transport/rates/{r['id']}/approve", headers=ADMIN).status_code == 200
    assert c.post(f"/api/transport/rates/{r['id']}/reject", headers=ADMIN, json={"reason": "x"}).status_code == 409
    assert c.get("/api/transport/for-pin/560037", headers=EMP).json()["transporters"][1]["rates"][0]["rate"] == 4500
    assert c.delete(f"/api/transport/my/rates/{r['id']}", headers=A).status_code == 409
    assert "Road One,560001,560099,9 MT,Per trip,4500.00" in c.get("/api/transport/rates/export", headers=ADMIN).text
    # switching the login off closes it
    assert c.put(f"/api/transport/transporters/{two}", headers=ADMIN, json={**T, "name": "Road Two", "email": "two@road.in", "priority": 1, "portal_access": False}).status_code == 200
    assert c.get("/api/transport/my/loads", headers=B).status_code == 401
    # PIN master: zone, and our own values win
    assert c.put("/api/transport/pins/560037", headers=ADMIN, json={"city": "Bengaluru East", "region": "29", "zone": "ka01", "lat": "12.95"}).status_code == 422
    assert c.put("/api/transport/pins/560037", headers=ADMIN, json={"city": "Bengaluru East", "region": "29", "zone": "ka01", "lat": "12.95", "lng": "77.69"}).status_code == 200
    p = c.get("/api/customer-master/pincode/560037", headers=EMP).json()
    assert (p["city"], p["transport_zone"], p["region"], len(p["transporters"])) == ("Bengaluru East", "KA01", "29", 2) and p["localities"]
    assert c.get("/api/customer-master/pincode/411001", headers=EMP).json()["city"] == "Pune"


def test_sales_areas(c):
    assert c.get("/api/transport/sales-areas", headers=EMP).json()[0]["data"]["recon_account"] == "140000"
    assert c.put("/api/transport/sales-areas", headers=ADMIN, json={"label": "Export", "data": {"sales_org": "1010", "dist_channel": "20", "division": "00"}}).json()["id"] == "1010/20/00"
    assert c.delete("/api/transport/sales-areas/1010/20/00", headers=ADMIN).status_code == 200
    assert len(c.get("/api/transport/sales-areas", headers=EMP).json()) == 1


def tree(*names):
    return [{"id": names[0].lower(), "name": names[0], "children": tree(*names[1:]) if names[1:] else []}]


def test_hierarchies_and_packing(c):
    # existing materials got the new steps in the right state, and the route was renumbered
    st = {(r["matnr"], r["view_id"]): r["status"] for r in sql("SELECT * FROM sku_view_status")}
    assert (st["1", "hierarchy"], st["1", "packing"], st["2", "hierarchy"], st["2", "packing"]) == ("To do", "Not started", "Done", "Done")
    assert [r["view_id"] for r in sql("SELECT view_id FROM view_routing ORDER BY order_index")] == [s for s, _ in material_extras.STEPS]
    route = {r["view_id"]: r for r in sql("SELECT * FROM view_routing")}
    assert route["hierarchy"]["workflow_id"] == route["basic"]["workflow_id"] and route["packing"]["team_id"] == "WH"

    HB = {"channel": "Trade", "name": "Category", "sap_class": "zcat", "class_type": "001", "mandatory": True,
          "levels": [{"name": n} for n in ("Category", "Sub", "Group", "Line")], "nodes": tree("Cook", "Pan", "Steel", "Pro")}
    assert c.post("/api/material-hierarchies", headers=EMP, json=HB).status_code == 403
    assert c.post("/api/material-hierarchies", headers=ADMIN, json={**HB, "levels": HB["levels"][:3]}).status_code == 422
    assert c.post("/api/material-hierarchies", headers=ADMIN, json={**HB, "nodes": tree("a", "b", "c", "d", "e")}).status_code == 422
    hid = c.post("/api/material-hierarchies", headers=ADMIN, json=HB).json()["id"]
    assert c.post("/api/material-hierarchies", headers=ADMIN, json=HB).status_code == 409
    h = c.get("/api/material-hierarchies", headers=EMP).json()["hierarchies"][0]
    assert h["sap_class"] == "ZCAT" and h["levels"][1]["charac"] == "ZCAT_SUB"

    m = c.post("/api/skus", headers=EMP, json={"kind": "single"}).json()["matnr"]
    det = c.get(f"/api/skus/{m}", headers=EMP).json()
    assert len(det["view_statuses"]) == 10 and [l["name"] for l in det["views"]["packing"]["levels"]] == ["Box", "Carton", "Pallet"]
    err = lambda r: (r.status_code, " ".join(r.json()["detail"]["errors"]))
    assert "is required on every material" in err(c.post(f"/api/skus/{m}/views/hierarchy/complete", headers=EMP))[1]
    put = lambda v, d: c.put(f"/api/skus/{m}/views/{v}", headers=EMP, json={"data": d})
    assert put("hierarchy", {"assignments": [{"hierarchy_id": hid, "path": ["cook", "nope"]}]}).status_code == 409
    assert put("hierarchy", {"assignments": [{"hierarchy_id": hid, "path": ["cook"]}, {"hierarchy_id": "", "path": []}]}).status_code == 200
    assert "choose the Sub" in err(c.post(f"/api/skus/{m}/views/hierarchy/complete", headers=EMP))[1]
    assert put("hierarchy", {"assignments": [{"hierarchy_id": hid, "path": ["cook", "pan", "steel", "pro"]}]}).status_code == 200
    assert c.post(f"/api/skus/{m}/views/hierarchy/complete", headers=EMP).status_code == 200
    # entries in use are protected
    assert c.put(f"/api/material-hierarchies/{hid}", headers=ADMIN, json={**HB, "nodes": tree("Other", "b", "c", "d")}).status_code == 409
    assert c.delete(f"/api/material-hierarchies/{hid}", headers=ADMIN).status_code == 409
    assert "001,ZCAT,Trade - Category,2,ZCAT_SUB,Sub,PAN,Pan,COOK" in c.get("/api/material-hierarchies/export", headers=EMP).text

    L = lambda q, pm="", items=(), u="": {"qty": q, "pack_material": pm, "items": list(items), "uom": u}
    put("packing", {"levels": [L("x", "", [{"component": "", "qty": "1"}]), L("6", "c1", u="BOX"), L("")]})
    e = err(c.post(f"/api/skus/{m}/views/packing/complete", headers=EMP))[1]
    assert all(x in e for x in ("whole number", "packaging material", "additional item", "unit BOX is already used"))
    # box skipped: 6 pieces in a carton, 40 cartons on a pallet
    put("packing", {"levels": [L(""), L("6", "c1", [{"component": "Manual", "qty": "1", "unit": "ea"}]), L("40", "p1")]})
    assert c.post(f"/api/skus/{m}/views/packing/complete", headers=EMP).status_code == 200
    sql("UPDATE skus SET status='Approved' WHERE matnr=:m", m=m)
    out = c.get("/api/skus/export/sap-load-file", headers=EMP).text
    assert "MARM,MEINH_CAR,Alternative unit: 1 CAR in EA,6" in out and "MEINH_PAL,Alternative unit: 1 PAL in EA,240" in out
    assert "AUSP,ZCAT_LINE,Line: Pro,PRO" in out and "quantity of CAR in one PAL,40" in out and "BOX" not in out


def test_customer_qualification(c):
    rid = c.post("/api/customer-master/requests", headers=EMP).json()["id"]
    url = f"/api/customer-master/requests/{rid}"
    r = c.get(url, headers=EMP).json()
    assert {i["field"] for i in r["validation_issues"] if i["tab"] == "7"} == {"doc_nda", "doc_contract"} and r["tab_issue_counts"]["7"] == 2
    up = lambda t, body=b"%PDF-1.4 a": c.post(f"{url}/documents/{t}", headers=EMP, files={"file": ("a.pdf", body, "application/pdf")})
    assert up("nda").status_code == 200 and up("contract").status_code == 200 and up("../x").status_code in (400, 404) and up("evil").status_code == 400
    for b in (b"%PDF-1 y1", b"%PDF-1 y2", b"%PDF-1 y2"):
        assert up("audited_financials", b).status_code == 200
    docs = c.get(url, headers=EMP).json()["documents"]
    assert sum(d["doc_type"] == "audited_financials" for d in docs) == 2
    f = f"{url}/documents/{docs[0]['id']}/file"
    assert c.get(f).status_code == 401 and c.get(f, headers=VEND).status_code == 403 and c.get(f, headers=EMP).status_code == 200
    assert not [i for i in c.get(url, headers=EMP).json()["validation_issues"] if i["tab"] == "7"]

    save = lambda p, h=EMP: c.put(f"{url}/qualification", headers=h, json=p)
    assert save({"answers": {"A1": {"v": "x"}}}).status_code == 422  # already on the form, so not a question
    assert save({"answers": {"C7": {"v": "Huge"}}}).status_code == 422 and save({"scores": {"fin_track": 6}}).status_code == 422
    save({"answers": {"A15": {"v": "Yes", "d": "cousin"}, "B2": {"v": "12"}}})
    q = save({"answers": {"D1": {"v": "5 Cr"}, "B2": None}}, ADMIN).json()  # second person's save keeps the first one's answers
    assert q["answers"] == {"A15": {"v": "Yes", "d": "cousin"}, "D1": {"v": "5 Cr"}} and q["answered"] == 2
    ids = [x["id"] for x in c.get("/api/customer-master/meta").json()["qualification"]["scorecard"]]
    q = save({"scores": {i: 4 for i in ids[:-1]}}).json()["result"]
    assert q["outcome"] is None and q["scored"] == 10
    q = save({"scores": {ids[-1]: 4}}).json()["result"]
    assert (q["total"], q["outcome"]) == (80.0, "Qualified")
    assert save({"scores": {ids[0]: 3}}).json()["result"]["outcome"] == "Qualified with conditions"
    assert save({"knockouts": {"sanctions": True}}).json()["result"]["outcome"] == "Do not appoint"
    sql("UPDATE customer_requests SET status='SUBMITTED' WHERE id=:i", i=rid); assert save({"answers": {"D3": {"v": "none"}}}).status_code == 200
    sql("UPDATE customer_requests SET status='APPROVED' WHERE id=:i", i=rid); assert save({"answers": {"D3": {"v": "x"}}}).status_code == 400
    sql("UPDATE customer_requests SET status='DRAFT' WHERE id=:i", i=rid)

    tid = c.get("/api/transport/transporters", headers=EMP).json()[0]["id"]
    assert c.put(url, headers=EMP, json={"general": {"tan": "BAD", "contact_person": "Asha"}, "company_code": {"credit_limit": "500000"},
                                         "sales_area": {"transporter_id": tid, "transport_zone": "KA01", "order_probability": "101"}}).status_code == 200
    assert {"tan", "order_probability"} <= {i["field"] for i in c.get(url, headers=EMP).json()["validation_issues"]}
    assert c.delete(f"/api/transport/transporters/{tid}", headers=ADMIN).status_code == 409  # in use
    exp = c.get(f"{url}/export?format=json", headers=EMP).json()
    assert (exp["KNVP-PARVW"], exp["KNVP-LIFNR"], exp["ADRC-TRANSPZONE"], exp["KNKK-KLIMK"]) == ("SP", "2100000", "KA01", "500000")
    assert c.delete(url, headers=EMP).status_code == 200 and not sql("SELECT * FROM customer_qualification WHERE request_id=:i", i=rid)


def test_questionnaire_matches_the_document():
    q = customer_master.qualification
    assert sum(w for *_, w in q.SCORECARD) == 100 and len(q.SCORECARD) == 11
    left_out = {"A1", "A2", "A3", "A5", "A6", "A7", "A8", "A9", "B28", "D9", "D23", "D34", "D35", "D36"}
    doc = {f"{s}{i}" for s, n in (("A", 16), ("B", 33), ("C", 20), ("D", 39)) for i in range(1, n + 1)}
    assert {k for k in q.QUESTIONS if k[0] != "H"} == doc - left_out


def test_payment_method_reaches_the_export(c):
    rid = c.post("/api/customer-master/requests", headers=EMP).json()["id"]
    url = f"/api/customer-master/requests/{rid}"
    zwels = lambda: c.get(f"{url}/export?format=json", headers=EMP).json()["KNB1-ZWELS"]
    assert sql("SELECT pay_methods FROM customer_company_code WHERE request_id=:i", i=rid)[0]["pay_methods"] == "E" and zwels() == "E"
    sql("UPDATE customer_company_code SET pay_methods=NULL WHERE request_id=:i", i=rid)  # made before the fix
    assert zwels() == "E"
    assert c.put(url, headers=EMP, json={"company_code": {"pay_methods": "", "credit_limit": "500000"}, "general": {"mobile": "9876543210"}}).status_code == 200
    r = c.get(url, headers=EMP).json()
    assert zwels() == "" and r["company_code_data"]["credit_limit"] == "500000" and r["mobile"] == "9876543210"
