"""add ET.3 email template for employee ticket delegation

Revision ID: 0023_employee_ticket_delegation_email_template
Revises: 0022_demo_request_email_template
Create Date: 2026-10-16

An admin can now delegate an employee ticket (EmployeeTicketService) to a specific
person or to a support group -- ET.3 notifies whoever it lands with, the same way
ST.2 notifies a vendor support desk assignee.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0023_employee_ticket_delegation_email_template"
down_revision: Union[str, None] = "0022_demo_request_email_template"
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

    template = {
        "process_key": "employee_tickets",
        "mail_key": "ET.3",
        "mail_label": "Ticket delegated to you",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Delegated to you",
        "status_strip_tone": "info",
        "subject": "Delegated to you: {{ticket_no}}: {{subject}}",
        "preheader": "{{admin_name}} delegated this ticket to you.",
        "heading": "{{admin_name}} delegated this ticket to you",
        "intro": "Note from {{admin_name}}: {{note}}\n\nRaised by {{raised_by}}:\n\n{{description}}",
        "detail_rows": json.dumps([["Ticket", "{{ticket_no}}"], ["Raised by", "{{raised_by}}"]]),
        "cta_label": "Open it",
        "cta_url": "{{portal_url}}/employee/dashboard",
        "outro": None,
        "footer_id": None,
        "sample_data": json.dumps({**sample_ticket, "admin_name": "Mayank", "note": "This looks like an access/permissions issue -- can you take it?"}),
    }

    existing = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = :mail_key"),
        {"mail_key": template["mail_key"]},
    ).first()
    if not existing:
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
            template,
        )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'ET.3'")
