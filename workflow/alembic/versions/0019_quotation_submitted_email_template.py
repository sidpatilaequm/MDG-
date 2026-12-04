"""add VQ.1 (Vendor Quotation Submitted) email template

Revision ID: 0019_quotation_submitted_email_template
Revises: 0018_material_inward_email_template
Create Date: 2026-09-15

Adds mail_key "VQ.1" for Vendor Quotation submission notifications sent to buyer.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0019_quotation_submitted_email_template"
down_revision: Union[str, None] = "0018_material_inward_email_template"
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
        "process_key": "quotations",
        "mail_key": "VQ.1",
        "mail_label": "Quotation Submitted by Vendor",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Quotation Submitted · Pending Commercial Evaluation",
        "status_strip_tone": "info",
        "subject": "Quotation {{quotation_number}} Submitted by {{vendor_name}}",
        "preheader": "Quotation {{quotation_number}} has been submitted against RFQ / PR {{rfq_number}}.",
        "heading": "Vendor Quotation {{quotation_number}}",
        "intro": "Dear Purchasing Team,\n\nSupplier {{vendor_name}} has submitted a commercial quotation ({{quotation_number}}) for RFQ / PR {{rfq_number}}.",
        "detail_rows": json.dumps([
            ["Quotation Number", "{{quotation_number}}"],
            ["RFQ / PR Reference", "{{rfq_number}}"],
            ["Vendor Name", "{{vendor_name}}"],
            ["Quotation Date", "{{quotation_date}}"],
            ["Quotation Validity", "{{valid_until}}"],
            ["Currency", "{{currency}}"],
            ["Subtotal", "{{currency}} {{subtotal_amount}}"],
            ["GST / Taxes", "{{currency}} {{gst_total_amount}}"],
            ["Freight Amount", "{{currency}} {{freight_amount}}"],
            ["Grand Total", "{{currency}} {{grand_total_amount}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Quoted Line Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Item / Description", "value_template": "{{description}}"},
                    {"header": "Quoted Qty", "value_template": "{{quoted_qty}} {{uom}}"},
                    {"header": "Unit Price", "value_template": "{{currency}} {{unit_price}}"},
                    {"header": "GST %", "value_template": "{{gst_percent}}%"},
                    {"header": "Line Total", "value_template": "{{currency}} {{line_total}}"},
                ],
            }
        ]),
        "cta_label": "Review Quotation & Compare",
        "cta_url": "{{portal_url}}/quotations",
        "outro": "Log in to the portal to evaluate commercial bids and initiate commercial comparison.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "quotation_number": "VQ-2026-00998",
            "rfq_number": "RFQ-2026-00301",
            "vendor_name": "Kite Polymers Pvt Ltd",
            "quotation_date": "2026-09-15",
            "valid_until": "2026-10-15",
            "currency": "INR",
            "subtotal_amount": "120000.00",
            "gst_total_amount": "21600.00",
            "freight_amount": "3400.00",
            "grand_total_amount": "145000.00",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"line_no": "1", "description": "Polymer Compound High Temp Grade A", "quoted_qty": "100", "uom": "KG", "unit_price": "1000.00", "gst_percent": "18", "line_total": "118000.00"},
                {"line_no": "2", "description": "Polymer Compound Grade B", "quoted_qty": "20", "uom": "KG", "unit_price": "1000.00", "gst_percent": "18", "line_total": "23600.00"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'VQ.1'")
