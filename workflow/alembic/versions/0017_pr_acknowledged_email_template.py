"""add PR.4 (Purchase Requisition Acknowledged) email template

Revision ID: 0017_pr_acknowledged_email_template
Revises: 0016_pr_approved_email_template
Create Date: 2026-09-15

Adds mail_key "PR.4" for Purchase Requisition receipt acknowledgement notifications.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0017_pr_acknowledged_email_template"
down_revision: Union[str, None] = "0016_pr_approved_email_template"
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
        "mail_key": "PR.4",
        "mail_label": "Purchase Requisition Acknowledged",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "PR Acknowledged · Procurement In-Progress",
        "status_strip_tone": "info",
        "subject": "Purchase Requisition {{pr_number}} Acknowledged by Procurement",
        "preheader": "Purchase Requisition {{pr_number}} has been acknowledged by the procurement team.",
        "heading": "Purchase Requisition {{pr_number}} Acknowledged",
        "intro": "Dear {{requested_by}},\n\nYour Purchase Requisition {{pr_number}} has been acknowledged and accepted into processing by procurement buyer {{buyer_name}}.",
        "detail_rows": json.dumps([
            ["PR Number", "{{pr_number}}"],
            ["Requester", "{{requested_by}}"],
            ["Assigned Buyer", "{{buyer_name}}"],
            ["Acknowledgement Date", "{{acknowledged_date}}"],
            ["Target PO Date", "{{target_po_date}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Acknowledged Line Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Item / Material", "value_template": "{{material_name}}"},
                    {"header": "Quantity", "value_template": "{{quantity}} {{uom}}"},
                    {"header": "Sourcing Route", "value_template": "{{sourcing_route}}"},
                ],
            }
        ]),
        "cta_label": "Track Requisition Status",
        "cta_url": "{{portal_url}}/purchase-requisitions",
        "outro": "You will receive further email updates when RFQs are issued or Purchase Orders are created.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "pr_number": "PR-2026-00481",
            "requested_by": "Rohan Sharma",
            "buyer_name": "Suresh Mehta (Senior Buyer)",
            "acknowledged_date": "2026-09-15",
            "target_po_date": "2026-09-18",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"line_no": "1", "material_name": "Connectors, Mil-Spec Gold 24Pin", "quantity": "100", "uom": "PCS", "sourcing_route": "RFQ / Tender"},
                {"line_no": "2", "material_name": "Shielded Cable Harness Assembly 5M", "quantity": "35", "uom": "NOS", "sourcing_route": "Direct Contract PO"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'PR.4'")
