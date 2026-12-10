"""The audit log's customer and material history: admins only, searchable."""
from test_mdg_updates import ADMIN, EMP, FakeBackend, eng, main, portal_auth, sql
from fastapi.testclient import TestClient

NET = {"X-Forwarded-For": "203.0.113.9"}


def test_history():
    portal_auth.httpx = FakeBackend
    with eng.begin() as con:
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=0")
        for t in ("customer_request_audit", "customer_requests", "user_details", "super_admin"): con.exec_driver_sql(f"DELETE FROM {t}")
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=1")
        con.exec_driver_sql("DELETE FROM sku_history WHERE matnr = 'H100'")
        con.exec_driver_sql("DELETE FROM skus WHERE matnr = 'H100'")
    sql("INSERT INTO super_admin (super_admin_id,email,password,is_active) VALUES (1,'admin@x.in','x',1)")
    sql("INSERT INTO user_details (user_id,email,password,user_type,is_active,super_admin_id) VALUES (2,'shadow@internal','x','SUPER_ADMIN',1,1),(10,'emp@x.in','x','EMPLOYEE',1,1)")
    sql("INSERT INTO customer_requests (id,request_no,status,name1) VALUES (1,'CMR-1','APPROVED','Lakshmi Traders'),(2,'CMR-2','REVIEW','Other Co')")
    sql("INSERT INTO customer_request_audit (request_id,action,detail,actor) VALUES (1,'CREATED',JSON_OBJECT('request_no','CMR-1'),'Customer (online)'),(1,'APPROVED',JSON_OBJECT('reason',''),'boss@x.in'),(2,'CREATED',NULL,'Customer (online)')")
    sql("INSERT IGNORE INTO skus (matnr,status) VALUES ('H100','Approved')")
    sql("INSERT INTO sku_basic (matnr,maktx,meins) VALUES ('H100','Bolt M8','EA')")
    sql("INSERT INTO sku_history (matnr,action,view_id,performed_by,notes) VALUES ('H100','Workflow Approved','basic','Workflow Engine','Step done')")
    c = TestClient(main.app)
    assert c.get("/api/mdg-history/customers", headers=NET).status_code == 401
    assert c.get("/api/mdg-history/customers", headers={**NET, **EMP}).status_code == 403
    r = c.get("/api/mdg-history/customers", headers={**NET, **ADMIN}).json()
    assert r["total"] == 3 and r["entries"][0]["action"] == "CREATED" and r["entries"][1]["customer"] == "Lakshmi Traders"
    assert c.get("/api/mdg-history/customers?q=boss", headers={**NET, **ADMIN}).json()["total"] == 1
    assert c.get("/api/mdg-history/customers?size=2&page=1", headers={**NET, **ADMIN}).json()["entries"][0]["request_no"] == "CMR-1"
    m = c.get("/api/mdg-history/materials?q=bolt", headers={**NET, **ADMIN}).json()
    assert m["total"] == 1 and m["entries"][0]["material"] == "Bolt M8" and m["entries"][0]["actor"] == "Workflow Engine"
