"""
Login check for everything that reaches WorkFlow from the internet.

Many older endpoints believe the ?user_id= in the address, and the proxy's /api/budget rule passes on any path.
So the check is here, in front of all of them: every request needs a portal login, unless it is in PUBLIC.
The user_id is then replaced with the person who is really signed in.

Programs on this server (backend_java) call WorkFlow directly, without the proxy's X-Forwarded-For header,
and are let through. WorkFlow itself listens on 127.0.0.1 only (run.sh).
"""
import re
from urllib.parse import parse_qsl, urlencode

from fastapi import HTTPException
from sqlalchemy import text
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse

from database import SessionLocal
from routers.portal_auth import require_user

PUBLIC = re.compile(r"/api/(customer-apply/.+|customer-master/meta/?)")
EMAIL_LINK = re.compile(r"/api/requests/action/[^/]+(/redirect)?/?")  # GET only; the link itself is signed
CLOSED = re.compile(r"/api/auth/(?!me(/|$)).*")  # WorkFlow's own accounts; the portal signs in through backend_java
ADMIN = re.compile(r"/api/(users|email-templates|report-schedules|mdg-history)(/.*)?|/api/requests/[^/]+/metadata/?")
ADMIN_TO_CHANGE = re.compile(r"/api/(workflows|stages)(/.*)?")
VENDOR = re.compile(r"/api/(vendor|transport|messages|requests|locations|materials|auth/me)(/.*)?")


def check(request: Request) -> int | None:
    """The id of the signed-in user, for ?user_id=. Raises when they may not do this."""
    path, reading = request.url.path, request.method in ("GET", "HEAD")
    if CLOSED.fullmatch(path):
        raise HTTPException(404, "Not Found")
    db = SessionLocal()
    try:
        user = require_user(request, db)
        if user.role != "admin" and (ADMIN.fullmatch(path) or (ADMIN_TO_CHANGE.fullmatch(path) and not reading)):
            raise HTTPException(403, "Only an administrator can do this.")
        if user.role == "vendor" and not VENDOR.fullmatch(path):
            raise HTTPException(403, "You don't have access to this.")
        if user.role == "admin":  # the main admin login has no row of its own in user_details
            return db.execute(text("SELECT MIN(user_id) FROM user_details WHERE user_type = 'SUPER_ADMIN'")).scalar() or user.user_id
        return user.user_id
    finally:
        db.close()


class PortalGuard:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/") or scope["method"] == "OPTIONS":
            return await self.app(scope, receive, send)
        request = Request(scope)
        path = scope["path"]
        local = "x-forwarded-for" not in request.headers and request.client and request.client.host in ("127.0.0.1", "::1")
        if local or PUBLIC.fullmatch(path) or (scope["method"] == "GET" and EMAIL_LINK.fullmatch(path)):
            return await self.app(scope, receive, send)
        try:
            uid = await run_in_threadpool(check, request)
        except HTTPException as e:
            return await JSONResponse({"detail": e.detail}, status_code=e.status_code)(scope, receive, send)
        query = parse_qsl(scope["query_string"].decode("latin-1"), keep_blank_values=True)
        if any(k == "user_id" for k, _ in query):
            query = [(k, v) for k, v in query if k != "user_id"] + ([("user_id", str(uid))] if uid else [])
            scope = {**scope, "query_string": urlencode(query).encode()}
        await self.app(scope, receive, send)
