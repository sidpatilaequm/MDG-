"""add ET.1-ET.2 email templates for employee-to-admin tickets

Revision ID: 0021_employee_ticket_email_templates
Revises: 0020_employee_account_created_email_template
Create Date: 2026-10-14

EmployeeTicketService (backend_java service/support) is the open-ended counterpart to the
vendor support desk (ST.1-ST.4, see 0013): an employee writes an issue, admins are notified,
an admin replies and the employee is notified back. Both internal, so neither gets a footer.

  - ET.1 "New employee ticket" -- to every admin when an employee raises or reopens a ticket.
  - ET.2 "Reply on your ticket" -- to the employee when an admin replies.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0021_employee_ticket_email_templates"
down_revision: Union[str, None] = "0020_employee_account_created_email_template"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA = "multimedia_governance"


def upgrade() -> None:
    conn = op.get_bind()
    import json

    sample_ticket = {
        "ticket_no": "EMP-00017", "subject": "Can't open the material inward screen",
        "raised_by": "Priya Menon",
        "description": "I get a blank page when I click Material Inward from my dashboard. Started this morning.",
    }

    templates = [
        {
            "process_key": "employee_tickets",
            "mail_key": "ET.1",
            "mail_label": "New employee ticket",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "New ticket",
            "status_strip_tone": "info",
            "subject": "New ticket {{ticket_no}}: {{subject}}",
            "preheader": "{{raised_by}} raised a ticket that needs a reply.",
            "heading": "{{raised_by}} raised this ticket",
            "intro": "{{description}}",
            "detail_rows": json.dumps([["Ticket", "{{ticket_no}}"], ["Raised by", "{{raised_by}}"]]),
            "cta_label": "Open it",
            "cta_url": "{{portal_url}}/admin/dashboard",
            "outro": None,
            "footer_id": None,
            "sample_data": json.dumps(sample_ticket),
        },
        {
            "process_key": "employee_tickets",
            "mail_key": "ET.2",
            "mail_label": "Reply on your ticket",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "Reply from admin",
            "status_strip_tone": "info",
            "subject": "Update on {{ticket_no}}: {{subject}}",
            "preheader": "{{admin_name}} replied to your ticket.",
            "heading": "{{admin_name}} replied to your ticket",
            "intro": "{{reply_text}}",
            "detail_rows": json.dumps([["Ticket", "{{ticket_no}}"]]),
            "cta_label": "Open the ticket",
            "cta_url": "{{portal_url}}/employee/dashboard",
            "outro": "Reply any time to continue this ticket.",
            "footer_id": None,
            "sample_data": json.dumps({
                "ticket_no": sample_ticket["ticket_no"], "subject": sample_ticket["subject"],
                "admin_name": "Mayank", "reply_text": "Fixed — please refresh and try again.",
            }),
        },
    ]

    for t in templates:
        existing = conn.execute(
            sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = :mail_key"),
            {"mail_key": t["mail_key"]},
        ).first()
        if existing:
            continue
        conn.execute(
            sa.text(f"""
                INSERT INTO {SCHEMA}.email_templates
                    (process_key, mail_key, mail_label, enabled, from_address, reply_to,
                     status_strip_text, status_strip_tone, subject, preheader, heading, intro,
                     detail_rows, cta_label, cta_url, outro, footer_id, sample_data)
                VALUES
                    (:process_key, :mail_key, :mail_label, 1, :from_address, :reply_to,
                     :status_strip_text, :status_strip_tone, :subject, :preheader, :heading, :intro,
                     :detail_rows, :cta_label, :cta_url, :outro, :footer_id, :sample_data)
            """),
            t,
        )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key IN ('ET.1', 'ET.2')")
