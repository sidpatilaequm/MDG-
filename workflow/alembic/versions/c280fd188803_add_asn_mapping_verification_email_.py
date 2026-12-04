"""add ASN mapping verification email template

Revision ID: c280fd188803
Revises: 0019_quotation_submitted_email_template
Create Date: 2026-10-05 08:56:34.370696

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c280fd188803'
down_revision: Union[str, None] = '0019_quotation_submitted_email_template'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


import json

SCHEMA = "multimedia_governance"

def upgrade() -> None:
    conn = op.get_bind()

    existing_footer = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_footers WHERE name = :name"),
        {"name": "Supplier footer"},
    ).first()
    footer_id = existing_footer[0] if existing_footer else None

    template = {
        "process_key": "asn_mapping",
        "mail_key": "ASN_MAP.1",
        "mail_label": "Approval required: ASN Mapping",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Awaiting Action",
        "status_strip_tone": "info",
        "subject": "[Approval Required] ASN Mapping — Tax Invoice Verification",
        "preheader": "A document is awaiting your compliance verification.",
        "heading": "Approval required: ASN Mapping – Tax Invoice Verification",
        "intro": "A document is awaiting your compliance verification.",
        "detail_rows": json.dumps([
            ["Document", "Tax Invoice Verification for ASN"],
            ["Stage", "Compliance Verification"],
            ["Type", "Approval"]
        ]),
        "cta_label": "Review Request",
        "cta_url": "{{frontend_request_url}}",
        "outro": "You can review and action this request by clicking the link above.\\n\\nIf you prefer to action it directly without logging in, use the links below:\\nApprove: {{approve_url}}\\nReject: {{reject_url}}",
        "footer_id": footer_id,
        "enabled": True,
        "table_blocks": None
    }

    cols = ", ".join(template.keys())
    vals = ", ".join([f":{k}" for k in template.keys()])
    op.execute(
        sa.text(f"INSERT INTO {SCHEMA}.email_templates ({cols}) VALUES ({vals})").bindparams(**template)
    )

def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'ASN_MAP.1'")
