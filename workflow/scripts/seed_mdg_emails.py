"""
Adds the emails the MDG sends but had no template for: supplier onboarding (VO.2, VO.4, VO.5, VO.6, VO.7),
vendor change requests (VCR.1, VCR.2) and new user accounts (USR.1). Safe to run again: existing rows stay.

  cd /opt/workflow && venv/bin/python scripts/seed_mdg_emails.py

The texts come from the WorkFlow migrations (written for Ankit's VMS), with the company name changed to
Aequm. VO.5 (application declined) had no migration and is written here. Workflow ids differ on this
server, so email_process_key is set by workflow name instead of the migrations' fixed ids.
"""
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from sqlalchemy import text  # noqa: E402

from database import engine  # noqa: E402

BRAND = "Aequm India Private Limited"
MIGRATIONS = ["0004_email_templates.py", "0005_change_request_email_templates.py",
              "0020_employee_account_created_email_template.py", "0024_vendor_company_added_email_template.py"]
VO5 = dict(
    process_key="vendor_onboarding", mail_key="VO.5", mail_label="Application declined", from_address=BRAND,
    status_strip_text="Not approved", status_strip_tone="bad",
    subject="Your supplier application — {{vendor_name}}", preheader="Our team has reviewed your application.",
    heading="We could not approve your application",
    intro="Hello {{contact_name}},\n\nWe reviewed the supplier registration for {{vendor_name}} and cannot approve it at this time.\n\nReason: {{reason}}",
    cta_label="Apply again", cta_url="{{portal_url}}/become-a-supplier",
    outro="If you can resolve this, you are welcome to submit a new application.",
    sample_data={"contact_name": "Ravi Shah", "vendor_name": "Kite Polymers Pvt Ltd", "reason": "The GST certificate is not readable."},
)


# Wording that only fits the VMS. The backend sends no password with USR.1, and passwords are never emailed.
OVERRIDES = {
    "USR.1": dict(
        intro="Hi {{first_name}},\n\nAn account has been created for you on the Aequm Master Data Portal.",
        detail_rows=[["Email", "{{email}}"], ["Role", "{{role}}"]],
        outro="Your administrator will tell you how to sign in. If you were given a password, change it after your first sign-in.\n\nIf you have trouble signing in, contact your administrator.",
    ),
    "VO.7": dict(intro="Hello {{contact_name}},\n\nGood news: {{company_added_name}} has also approved {{vendor_name}} as a supplier. You can keep using your existing vendor portal login."),
}


class Conn:
    """The migration's connection, minus its updates of workflows by fixed id (those ids are other workflows here)."""
    def __init__(self, conn):
        self.conn = conn

    def execute(self, stmt, *a, **k):
        if re.search(r"UPDATE\s+\S*workflows\s", str(stmt), re.I):
            return None
        return self.conn.execute(stmt, *a, **k)


class Op:
    def __init__(self, conn):
        self.c = Conn(conn)

    def get_bind(self):
        return self.c

    def execute(self, stmt):
        return self.c.execute(text(stmt) if isinstance(stmt, str) else stmt)


def brand(value):
    if isinstance(value, str):
        value = re.sub(r"Ankit (Aerospace|Fasteners) Private Limited( <[^>]*>)?", BRAND, value)
        return value.replace("reshma.tv@ankitgroup.com", "name@aequmindia.in")
    if isinstance(value, list):
        return [brand(v) for v in value]
    if isinstance(value, dict):
        return {k: brand(v) for k, v in value.items()}
    return value


def main():
    with engine.begin() as conn:
        before = {r[0] for r in conn.execute(text("SELECT mail_key FROM email_templates"))}
        schema = conn.execute(text("SELECT DATABASE()")).scalar()
        for name in MIGRATIONS:
            spec = importlib.util.spec_from_file_location(name[:-3], os.path.join(HERE, "..", "alembic", "versions", name))
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            mod.op, mod.SCHEMA = Op(conn), schema
            mod.upgrade()
        if "VO.5" not in before and not conn.execute(text("SELECT 1 FROM email_templates WHERE mail_key = 'VO.5'")).first():
            footer = conn.execute(text("SELECT id FROM email_footers WHERE name = 'Supplier footer'")).scalar()
            row = {**VO5, "sample_data": json.dumps(VO5["sample_data"]), "footer_id": footer}
            conn.execute(text(f"INSERT INTO email_templates ({', '.join(row)}, enabled) VALUES ({', '.join(':' + k for k in row)}, 1)"), row)
        added = [r for r in conn.execute(text("SELECT * FROM email_templates")).mappings() if r["mail_key"] not in before]
        for r in added:  # only the new rows: an admin's own edits are never touched
            cols = {k: brand(json.loads(r[k]) if k in ("detail_rows", "sample_data", "table_blocks") and isinstance(r[k], str) else r[k])
                    for k in ("from_address", "subject", "preheader", "heading", "intro", "outro", "detail_rows", "sample_data", "footer_override_reason", "footer_override_legal")}
            cols.update(OVERRIDES.get(r["mail_key"], {}))
            for k in ("detail_rows", "sample_data"):
                cols[k] = json.dumps(cols[k]) if cols[k] is not None else None
            conn.execute(text(f"UPDATE email_templates SET {', '.join(f'{k} = :{k}' for k in cols)} WHERE id = :id"), {**cols, "id": r["id"]})
        for key, wf in (("vendor_onboarding", "Vendor Onboarding"), ("vendor_change_request", "Vendor Change Request")):
            conn.execute(text("UPDATE workflows SET email_process_key = :k WHERE name = :n AND email_process_key IS NULL"), {"k": key, "n": wf})
        conn.execute(text("UPDATE email_footers SET reason_text = REPLACE(reason_text, 'Ankit', 'Aequm') WHERE name = 'Supplier footer'"))
        print("added:", ", ".join(sorted(r["mail_key"] for r in added)) or "nothing")


if __name__ == "__main__":
    main()
