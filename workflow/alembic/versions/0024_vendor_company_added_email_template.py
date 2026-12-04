"""seed VO.7 (vendor's second company approved) email template

Revision ID: 0024_vendor_company_added_email_template
Revises: 0023_employee_ticket_delegation_email_template
Create Date: 2026-10-30

Vendor Approval (workflow id 8) now routes a vendor to one or both of Ankit Aerospace/Ankit
Fasteners independently -- backend_java's SupplierRegistrationService provisions the vendor's
account (and sends VO.6) the moment the FIRST routed company team approves, rather than waiting
for every routed company. VO.7 is the short follow-up sent when a SECOND company later approves
for an already-provisioned vendor -- no new credentials, just "this company is now available
too" (see SupplierRegistrationService.sendCompanyAddedEmail).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0024_vendor_company_added_email_template"
down_revision: Union[str, None] = "0023_employee_ticket_delegation_email_template"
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

    existing = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = :mail_key"),
        {"mail_key": "VO.7"},
    ).first()
    if existing:
        return

    import json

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
        {
            "process_key": "vendor_onboarding",
            "mail_key": "VO.7",
            "mail_label": "A second company has also approved you",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "Approved · now active for another company",
            "status_strip_tone": "ok",
            "subject": "{{company_added_name}} has also approved {{vendor_name}}",
            "preheader": "No new login needed — sign in with your existing vendor portal credentials.",
            "heading": "You're now approved for another company",
            "intro": (
                "Hello {{contact_name}},\n\n"
                "Good news — {{company_added_name}} has also approved {{vendor_name}} as a supplier. "
                "You can keep using your existing vendor portal login; this company's purchase "
                "requests and orders will now show up alongside what you already had."
            ),
            "detail_rows": json.dumps([
                ["Vendor code", "{{vendor_code}}"],
                ["Newly approved for", "{{company_added_name}}"],
            ]),
            "cta_label": "Sign in to the portal",
            "cta_url": "{{portal_url}}/login",
            "outro": "No action is needed from you — this is just a heads-up.",
            "footer_id": footer_id,
            "sample_data": json.dumps({
                "contact_name": "Ravi Shah", "vendor_name": "Kite Polymers Pvt Ltd",
                "vendor_code": "VEND-8F21C4A9", "company_added_name": "Ankit Fasteners Private Limited",
            }),
        },
    )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'VO.7'")
