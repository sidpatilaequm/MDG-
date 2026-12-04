"""add DEM.1 email template for the public landing page's demo request form

Revision ID: 0022_demo_request_email_template
Revises: 0021_employee_ticket_email_templates
Create Date: 2026-10-14

The "Request a demo" form on nexd/index.html (the public landing page, served as static
HTML) posts to backend_java's DemoRequestController, which has nothing else to do with the
submission besides email it to sales -- so one template, no in-app recipient.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0022_demo_request_email_template"
down_revision: Union[str, None] = "0021_employee_ticket_email_templates"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA = "multimedia_governance"


def upgrade() -> None:
    conn = op.get_bind()
    import json

    sample = {
        "name": "Alok Jayant", "email": "alok@example.com", "company": "Example Industries Pvt Ltd",
        "erp": "SAP S/4HANA", "message": "Supplier onboarding with GST verification, budget checks on requisitions.",
    }

    template = {
        "process_key": "landing_page",
        "mail_key": "DEM.1",
        "mail_label": "Demo request from the website",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "New demo request",
        "status_strip_tone": "info",
        "subject": "Demo request: {{company}}",
        "preheader": "{{name}} asked for a demo on the website.",
        "heading": "{{name}} wants a demo",
        "intro": "{{message}}",
        "detail_rows": json.dumps([
            ["Name", "{{name}}"], ["Email", "{{email}}"],
            ["Company", "{{company}}"], ["ERP in use", "{{erp}}"],
        ]),
        "cta_label": None,
        "cta_url": None,
        "outro": None,
        "footer_id": None,
        "sample_data": json.dumps(sample),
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'DEM.1'")
