"""
One-time setup for Become a Customer. Safe to run again: whatever already exists is left as it is.

  cd /opt/workflow && venv/bin/python scripts/setup_customer_onboarding.py --approver someone@company.com "First Last"

Creates the approver's employee account (if there is none), the approver group with that person in it, the
workflow, the four emails and the questionnaire in Form Studio. A new account gets the password in
APPROVER_PASSWORD; without it a random one that nobody knows, until an administrator sets one under Users.
"""
import argparse
import os
import secrets
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

import httpx  # noqa: E402
from sqlalchemy import text  # noqa: E402

import models  # noqa: E402
from database import SessionLocal  # noqa: E402

PROCESS_KEY, FORM_KEY = "customer_onboarding", "become_a_customer"
STUDIO = os.environ.get("FORMSTUDIO_URL", "http://127.0.0.1:8010")

FOOTER = "You receive this email because an application to become a customer was submitted with this address."
DETAILS = [["Reference", "{{request_no}}"], ["Customer", "{{customer}}"]]
SAMPLE = {"contact_person": "Asha Rao", "request_no": "CMR-2026-000001", "customer": "Sample Traders Pvt Ltd", "reason": "The cheque copy is not readable.", "stage": "Customer approval", "note": ""}
EMAILS = [
    dict(mail_key="CUST.1", mail_label="Customer: application received", status_strip_text="Application received", status_strip_tone="info",
         subject="We received your application ({{request_no}})", heading="Thank you for your application",
         intro="Dear {{contact_person}},\n\nWe received your documents and answers. Our team will check them and write to you at this address with the decision.",
         detail_rows=DETAILS, footer_override_reason=FOOTER),
    dict(mail_key="CUST.2", mail_label="Approvers: new customer application", status_strip_text="Waiting for your decision", status_strip_tone="warn",
         subject="Customer application {{request_no}}: {{customer}}", heading="A customer application needs your decision",
         intro="Sign in, open Work Flow Approval and choose {{request_no}}. Check the customer's documents and answers, fill in what is missing, and approve or reject.\n\n{{note}}",
         detail_rows=DETAILS + [["Step", "{{stage}}"]], cta_label="Open the portal", cta_url="{{portal_url}}/login",
         footer_override_reason="You receive this email because you are an approver for customer applications."),
    dict(mail_key="CUST.3", mail_label="Customer: application approved", status_strip_text="Approved", status_strip_tone="ok",
         subject="Your application {{request_no}} is approved", heading="Welcome as our customer",
         intro="Dear {{contact_person}},\n\nYour application has been approved. Our sales team will contact you about the next steps.",
         detail_rows=DETAILS, footer_override_reason=FOOTER),
    dict(mail_key="CUST.4", mail_label="Customer: application not approved", status_strip_text="Not approved", status_strip_tone="bad",
         subject="Your application {{request_no}}", heading="We could not approve your application",
         intro="Dear {{contact_person}},\n\nWe checked your application and cannot approve it.\n\nReason: {{reason}}\n\nIf you can resolve this, you are welcome to apply again.",
         detail_rows=DETAILS, cta_label="Apply again", cta_url="{{portal_url}}/become-a-customer", footer_override_reason=FOOTER),
]


# ---- questionnaire: the parts of the Customer Qualification Questionnaire that the customer can answer
def t(prompt, help=None, must=False):
    return dict(prompt=prompt, help_text=help, question_type="short_text", is_mandatory=must, max_length=2000)


def pick(prompt, options, must=False, dropdown=False, help=None, many=False):
    return dict(prompt=prompt, help_text=help, question_type="multi_choice" if many else "single_choice", is_mandatory=must,
                is_dropdown=dropdown, options=[{"label": o} for o in options])


def yn(prompt, follow=None, must=False, when="Yes", follow_must=False):
    """Yes/No; `follow` is a question that appears after the answer `when`."""
    return dict(pick(prompt, ["Yes", "No"], must), _follow=(when, t(follow, must=follow_must)) if follow else None)


def table(prompt, columns, must=False, rows=10, help=None):
    return dict(prompt=prompt, help_text=help, question_type="table", is_mandatory=must, max_rows=rows,
                columns=[dict(label=c[0], column_type=c[1] if len(c) > 1 else "text", is_required=len(c) > 2) for c in columns])


FORM = [
    ("Your company", [
        t("When was the business established?", "Date or year", must=True),
        t("Billing address, if different from the GST certificate"),
        table("Delivery addresses and warehouses", [("Address",), ("City",), ("PIN code",)]),
        table("Owners, partners or directors", [("Name", "text", 1), ("Role",), ("Shareholding %", "number")], must=True, rows=15),
        table("Key contacts", [("Name", "text", 1), ("Department",), ("Phone",), ("Email",)], help="For example owner, purchase, accounts, logistics"),
        t("Parent, group or sister companies", "Also any account you already have with us under another name"),
        yn("Is any owner or director related to one of our employees or directors?", "Please give details", follow_must=True),
        t("Licences you need to trade in our products", "Licence number and validity"),
    ]),
    ("Your business", [
        t("Nature of your business and main product lines", must=True),
        t("Years of experience in this or a related category"),
        table("Annual turnover, last three years", [("Financial year", "text", 1), ("Turnover (INR)", "number", 1)], rows=3),
        t("Areas or markets you cover", must=True),
        t("Number and type of your own customers", "For example outlets, sub-dealers, end users"),
        table("Your top customers", [("Customer", "text", 1), ("Share of your sales %", "number")], rows=5),
        t("Your total yearly purchase of our product category, from all suppliers"),
        table("What you expect to buy from us", [("Year", "text", 1), ("Value (INR)", "number"), ("Quantity",)], rows=3),
        t("Expected product mix"),
        t("Expected order frequency and average order size"),
        t("Competing brands you handle, with approximate share"),
        yn("Will you continue with these brands?", "Which ones?"),
        t("Why would you like to work with us?"),
        table("Trade references", [("Company", "text", 1), ("Contact person",), ("Phone or email",)], rows=5, help="At least two, if possible"),
    ]),
    ("Team, storage and delivery", [
        t("Number of sales staff and the areas they cover"),
        t("Warehouse or storage area", "Owned or rented, size, special storage"),
        t("Delivery vehicles and logistics"),
        t("Systems you use for billing and stock"),
        yn("Are you willing to share your sales and stock data with us?", "How often?"),
        t("Technical or after-sales service you can offer"),
        yn("Is there a succession plan or second line of management?"),
    ]),
    ("Market and promotion", [
        t("Market segments you serve"),
        t("Who uses the products in the end, and for what?"),
        pick("How are the brands you sell today positioned?", ["Premium", "Mid", "Economy"]),
        t("Showroom or outlet: location and size"),
        yn("Are you willing to display our branding?"),
        t("Website, marketplaces and social media", "Links"),
        yn("Do you sell online?", "On which platforms, and what is your pricing policy?"),
        t("Promotions you run today"),
        yn("Are you willing to take part in our campaigns or share their cost?", "Budget, if any"),
        t("Marketing support you expect from us"),
        yn("Are you willing to attend product training?"),
        yn("Are you willing to share market feedback, competitor prices and complaints?"),
        yn("Do you keep a database of end customers that can lawfully be shared?"),
        pick("May we send you marketing messages?", ["Email", "SMS", "WhatsApp", "Post", "No"], help="Choose the ways you agree to, or No", many=True),
        yn("May we name you as a customer or reference?"),
        t("Awards, certifications or memberships"),
    ]),
    ("Finance and payment", [
        t("Net worth or owners' capital", "From the latest balance sheet"),
        table("Profit and cash flow, last three years", [("Financial year", "text", 1), ("Net profit (INR)", "number"), ("Operating cash flow (INR)", "number")], rows=3),
        t("Total borrowings and lenders"),
        t("Working capital limits sanctioned, and how much is used"),
        yn("Are your financial statements audited?", "Any qualification by the auditor?"),
        t("External credit rating or score", "Agency, rating and date"),
        t("Major fixed assets or property owned"),
        t("Years with your current bank"),
        yn("Any cheque returns or payment defaults in the last 12 months?", "How many, and why?", must=True, follow_must=True),
        table("Supplier references", [("Supplier", "text", 1), ("Payment terms",), ("Contact",)], rows=5, help="At least two, if possible"),
        pick("Preferred way to pay", ["Bank transfer", "Cheque", "Letter of credit", "Channel finance", "Other"], must=True, dropdown=True),
        t("Payment terms you would like", "Advance, or days of credit", must=True),
        t("Credit limit you would like", "Amount, and how you arrived at it"),
        pick("Security you can offer", ["Bank guarantee", "Security deposit", "Letter of credit", "Post-dated cheques", "Personal guarantee", "None"], dropdown=True),
        t("Value and validity of the security"),
        yn("Do you accept interest on overdue payments?", "At what rate?"),
        t("Email for invoices and statements", must=True),
    ]),
    ("Tax and compliance", [
        yn("Were your GST returns filed regularly for the last six periods?"),
        yn("Were your income tax returns filed for the last two years?"),
        yn("Does tax deduction or collection at source (TDS/TCS) apply to you?", "Any lower-deduction certificate?"),
        yn("Does e-invoicing apply to you?"),
        yn("Is there any pending litigation, insolvency case or tax demand?", "Please give details", must=True, follow_must=True),
        yn("Is any owner or director a politically exposed person or a government official?", must=True),
        yn("Do you accept our code of conduct and anti-bribery policy?", must=True),
    ]),
]


def setup_account(db, email, name):
    uid = db.execute(text("SELECT user_id FROM user_details WHERE LOWER(email) = :e"), {"e": email}).scalar()
    if uid:
        print(f"account: {email} exists (user {uid})")
        return uid
    import bcrypt
    first, _, last = name.partition(" ")
    admin = db.execute(text("SELECT super_admin_id FROM user_details WHERE user_type = 'SUPER_ADMIN' ORDER BY user_id LIMIT 1")).scalar() \
        or db.execute(text("SELECT MIN(super_admin_id) FROM super_admin")).scalar()
    pw = bcrypt.hashpw((os.environ.get("APPROVER_PASSWORD") or secrets.token_urlsafe(32)).encode(), bcrypt.gensalt(10, prefix=b"2a")).decode()
    uid = db.execute(text("INSERT INTO user_details (email, password, first_name, last_name, super_admin_id, user_type, is_active, signup_date, created_date, modified_date) "
                          "VALUES (:e, :p, :f, :l, :a, 'EMPLOYEE', 1, DATE_FORMAT(NOW(), '%Y-%m-%dT%H:%i:%s'), NOW(), NOW())"),
                     {"e": email, "p": pw, "f": first, "l": last or None, "a": admin}).lastrowid
    auth = db.execute(text("SELECT auth_id FROM `authorization` WHERE LOWER(auth_key) = 'employee'")).scalar()
    if auth:
        db.execute(text("INSERT INTO user_authentication (auth_key, is_active, user_id, created_date, modified_date) VALUES (:k, 1, :u, NOW(), NOW())"), {"k": str(auth), "u": uid})
    db.execute(text("INSERT INTO employee (employee_code, email, name, user_id) VALUES (:c, :e, :n, :u)"),
               {"c": "EMP-" + secrets.token_hex(3).upper(), "e": email, "n": name, "u": uid})
    print(f"account: created {email} (user {uid}, employee)")
    return uid


def setup_workflow(db, uid):
    wf = db.query(models.Workflow).filter(models.Workflow.email_process_key == PROCESS_KEY).first()
    if wf:
        print(f"workflow: exists (#{wf.id}); its groups and members are left alone")
        return
    group = models.ApproverGroup(name="Customer Approvers", description="Any one member can approve or reject a customer application.")
    db.add(group)
    db.flush()
    db.add(models.ApproverGroupMember(group_id=group.id, user_id=uid, sequential_order=0, is_optional=False))
    wf = models.Workflow(name="Customer Onboarding", description="Applications from the Become a Customer page. Decided in Work Flow Approval.",
                         type=models.WorkflowType.approval, is_active=True, email_process_key=PROCESS_KEY,
                         rejection_behavior=models.RejectionBehavior.stop, notification_channel=models.NotificationChannel.email)
    db.add(wf)
    db.flush()
    db.add(models.WorkflowStage(workflow_id=wf.id, name="Customer approval", type=models.WorkflowType.approval, order=1, approver_group_id=group.id,
                                sla_hours=48, voting_rule=models.VotingRule.any, requires_portal_action=True))
    print(f"workflow: created #{wf.id}, group #{group.id}")


def setup_emails(db):
    for e in EMAILS:
        if db.query(models.EmailTemplate).filter(models.EmailTemplate.mail_key == e["mail_key"]).first():
            print(f"email {e['mail_key']}: exists")
            continue
        db.add(models.EmailTemplate(process_key=PROCESS_KEY, enabled=True, from_address="Aequm India Private Limited", sample_data=SAMPLE, **e))
        print(f"email {e['mail_key']}: created")


def setup_form():
    with httpx.Client(base_url=STUDIO, timeout=30) as http:
        def call(method, path, **kw):
            r = http.request(method, path, **kw)
            if r.status_code >= 300:
                raise SystemExit(f"Form Studio refused {method} {path}: {r.status_code} {r.text[:400]}")
            return r.json() if r.content else None

        have = next((p for p in call("GET", "/api/processes") if p.get("external_key") == FORM_KEY), None)
        if have:
            print(f"form: exists (#{have['id']})")
            return
        head = {"name": "Customer Onboarding", "description": "Questions on the Become a Customer page"}
        pid = call("POST", "/api/processes", json={**head, "status": "draft"})["id"]
        n = 0
        for title, questions in FORM:
            sid = call("POST", f"/api/processes/{pid}/sections", json={"title": title})["sections"][-1]["id"]
            for item in questions:
                follow = item.get("_follow")
                form = call("POST", f"/api/sections/{sid}/questions", json={k: v for k, v in item.items() if k != "_follow"})
                made = form["sections"][-1]["questions"][-1]  # Form Studio answers with the whole form
                n += 1
                if follow:
                    option = next(o["id"] for o in made["options"] if o["label"] == follow[0])
                    call("POST", f"/api/sections/{sid}/questions", json={**follow[1], "depends_on_question_id": made["id"], "depends_on_option_id": option})
                    n += 1
        call("PUT", f"/api/processes/{pid}", json={**head, "status": "published"})
        call("PATCH", f"/api/processes/{pid}/activate", params={"key": FORM_KEY})
        print(f"form: created #{pid} with {n} questions, published and active")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--approver", nargs=2, metavar=("EMAIL", "NAME"), required=True)
    email, name = p.parse_args().approver
    db = SessionLocal()
    try:
        setup_workflow(db, setup_account(db, email.strip().lower(), name.strip()))
        setup_emails(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    setup_form()
