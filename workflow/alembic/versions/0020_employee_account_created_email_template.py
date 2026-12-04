"""add USR.1 (Employee Account Created) email template

Revision ID: 0020_employee_account_created_email_template
Revises: c280fd188803
Create Date: 2026-10-13

Adds mail_key "USR.1" for the welcome email sent when an admin creates a new
employee account (UserDetailService.createEmployeeUser) -- previously this
only sent a hardcoded plain-text SimpleMailMessage, not a real template like
every other transactional email in this app.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0020_employee_account_created_email_template"
down_revision: Union[str, None] = "c280fd188803"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA = "multimedia_governance"


def upgrade() -> None:
    conn = op.get_bind()

    existing_footer = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_footers WHERE name = :name"),
        {"name": "Supplier footer"},
    ).first()
    footer_id = existing_footer[0] if existing_footer else None

    template = {
        "process_key": "user_management",
        "mail_key": "USR.1",
        "mail_label": "Employee Account Created",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Account Ready",
        "status_strip_tone": "ok",
        "subject": "Your {{company_name}} account has been created",
        "preheader": "Here's how to sign in for the first time.",
        "heading": "Welcome to {{company_name}}",
        "intro": "Hi {{first_name}},\n\nAn account has been created for you on the NexD Support Portal. Your sign-in details are below.",
        "detail_rows": json.dumps([
            ["Email", "{{email}}"],
            ["Temporary password", "{{temp_password}}"],
            ["Role", "{{role}}"],
        ]),
        "table_blocks": None,
        "cta_label": "Log In",
        "cta_url": "{{portal_url}}",
        "outro": "How to log in:\n\n1. Open the portal using the button above.\n2. Sign in with your email ({{email}}) and the temporary password above.\n3. You'll be asked to set a new password on first login -- choose one only you know.\n\nIf you run into any trouble signing in, reach out to your administrator.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "first_name": "Reshma",
            "email": "reshma.tv@ankitgroup.com",
            "temp_password": "TempPass#2026",
            "role": "Employee",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
        }),
    }

    existing = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = :mail_key"),
        {"mail_key": template["mail_key"]},
    ).first()
    if existing:
        return

    conn.execute(
        sa.text(f"""
            INSERT INTO {SCHEMA}.email_templates
                (process_key, mail_key, mail_label, enabled, from_address, reply_to,
                 status_strip_text, status_strip_tone, subject, preheader, heading, intro,
                 detail_rows, table_blocks, cta_label, cta_url, outro, footer_id, sample_data)
            VALUES
                (:process_key, :mail_key, :mail_label, 1, :from_address, :reply_to,
                 :status_strip_text, :status_strip_tone, :subject, :preheader, :heading, :intro,
                 :detail_rows, :table_blocks, :cta_label, :cta_url, :outro, :footer_id, :sample_data)
        """),
        template,
    )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'USR.1'")
