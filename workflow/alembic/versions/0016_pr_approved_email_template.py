"""add PR.3 (Purchase Requisition Approved) email template

Revision ID: 0016_pr_approved_email_template
Revises: 0015_gate_entry_email_template
Create Date: 2026-09-15

Adds mail_key "PR.3" for Purchase Requisition approval notifications.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0016_pr_approved_email_template"
down_revision: Union[str, None] = "0015_gate_entry_email_template"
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
        "process_key": "purchase_requisitions",
        "mail_key": "PR.3",
        "mail_label": "Purchase Requisition Approved",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "PR Approved · Ready for RFQ / PO Processing",
        "status_strip_tone": "success",
        "subject": "Purchase Requisition {{pr_number}} Approved",
        "preheader": "Purchase Requisition {{pr_number}} has been fully approved.",
        "heading": "Purchase Requisition {{pr_number}} Approved",
        "intro": "Dear Team,\n\nPurchase Requisition {{pr_number}} requested by {{requested_by}} has been approved by {{approved_by}}.",
        "detail_rows": json.dumps([
            ["PR Number", "{{pr_number}}"],
            ["Requester", "{{requested_by}}"],
            ["Department", "{{department_name}}"],
            ["Approved By", "{{approved_by}}"],
            ["Approval Date", "{{approval_date}}"],
            ["Total Estimated Value", "{{currency}} {{total_amount}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Approved Requisition Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Item / Material", "value_template": "{{material_name}}"},
                    {"header": "Quantity", "value_template": "{{quantity}} {{uom}}"},
                    {"header": "Est. Price", "value_template": "{{currency}} {{estimated_price}}"},
                    {"header": "Line Total", "value_template": "{{currency}} {{total_price}}"},
                ],
            }
        ]),
        "cta_label": "View Approved Requisition",
        "cta_url": "{{portal_url}}/purchase-requisitions",
        "outro": "Procurement team may now proceed with sourcing, RFQ creation, or direct PO release.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "pr_number": "PR-2026-00481",
            "requested_by": "Rohan Sharma",
            "department_name": "Avionics Engineering",
            "approved_by": "Deepak Patel (Head of Dept)",
            "approval_date": "2026-09-15",
            "currency": "INR",
            "total_amount": "285000.00",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"line_no": "1", "material_name": "Connectors, Mil-Spec Gold 24Pin", "quantity": "100", "uom": "PCS", "estimated_price": "1800.00", "total_price": "180000.00"},
                {"line_no": "2", "material_name": "Shielded Cable Harness Assembly 5M", "quantity": "35", "uom": "NOS", "estimated_price": "3000.00", "total_price": "105000.00"},
            ],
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'PR.3'")
