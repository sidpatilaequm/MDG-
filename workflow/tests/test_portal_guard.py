"""Nobody reaches WorkFlow from the internet without a portal login, and nobody acts as someone else."""
import pytest
from test_mdg_updates import ADMIN, EMP, VEND, FakeBackend, eng, main, portal_auth, sql
from fastapi.testclient import TestClient

NET = {"X-Forwarded-For": "203.0.113.9"}


@pytest.fixture(scope="module")
def c():
    portal_auth.httpx = FakeBackend
    with eng.begin() as con:
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=0")
        for t in ("user_details", "super_admin"): con.exec_driver_sql(f"DELETE FROM {t}")
        con.exec_driver_sql("SET FOREIGN_KEY_CHECKS=1")
    sql("INSERT INTO super_admin (super_admin_id,email,password,is_active) VALUES (1,'admin@x.in','x',1)")
    sql("INSERT INTO user_details (user_id,email,password,user_type,is_active,super_admin_id,first_name) VALUES (2,'shadow@internal','x','SUPER_ADMIN',1,1,'Shadow'),(10,'emp@x.in','x','EMPLOYEE',1,1,'Emp'),(11,'vendor@x.in','x','VENDOR',1,1,'Ven')")
    return TestClient(main.app)


@pytest.mark.parametrize("method,path", [
    ("GET", "/api/requests/?user_id=2"), ("POST", "/api/requests/action/1?action=approved&user_id=2"), ("POST", "/api/approvals/?user_id=2"),
    ("GET", "/api/workflows/?user_id=2"), ("POST", "/api/stages/approver-groups?name=x&user_id=2"), ("GET", "/api/employees"), ("POST", "/api/employees"),
    ("GET", "/api/users/list"), ("POST", "/api/users/create"), ("GET", "/api/messages/?user_id=2"), ("GET", "/api/skus"), ("GET", "/api/bom/records"), ("GET", "/api/../api/employees")])
def test_needs_login(c, method, path):
    assert c.request(method, path, headers=NET).status_code == 401
    assert c.request(method, path).status_code == 401  # not through the proxy, but not from this machine either


def test_accounts_closed(c):
    for p in ("register", "login", "refresh"):
        assert c.post(f"/api/auth/{p}", headers={**NET, **ADMIN}, json={}).status_code == 404


def test_roles(c):
    g = lambda m, p, h: c.request(m, p, headers={**NET, **h}).status_code
    assert g("GET", "/api/users/list", EMP) == 403 and g("GET", "/api/users/list", ADMIN) == 200
    assert g("POST", "/api/stages/approver-groups?name=x&user_id=2", EMP) == 403
    assert g("GET", "/api/employees", VEND) == 403 and g("GET", "/api/employees", EMP) == 200
    assert g("GET", "/api/workflows/?user_id=1", EMP) == 200 and g("GET", "/api/requests/?user_id=1", VEND) == 200


def test_cannot_be_someone_else(c):
    me = lambda h: c.get("/api/auth/me?user_id=2&user_id=2", headers={**NET, **h}).json()["email"]
    assert me(EMP) == "emp@x.in" and me(VEND) == "vendor@x.in" and me(ADMIN) == "shadow@internal"


def test_public_and_local(c):
    assert c.get("/api/customer-master/meta", headers=NET).status_code == 200
    assert c.get("/api/requests/action/not-a-real-token", headers=NET).status_code in (400, 401) and "sign in" not in c.get("/api/requests/action/x", headers=NET).text.lower()
    local = TestClient(main.app, client=("127.0.0.1", 5000))
    assert local.get("/api/requests/?user_id=2").status_code == 200  # backend_java
    assert local.get("/api/requests/?user_id=2", headers=NET).status_code == 401
