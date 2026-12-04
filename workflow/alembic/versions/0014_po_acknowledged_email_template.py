"""add PO.2 (Purchase Order Acknowledged) email template

Revision ID: 0014_po_acknowledged_email_template
Revises: 0013_asn_created_email_template
Create Date: 2026-09-15

Adds mail_key "PO.2" for Purchase Order acknowledgement notifications sent to
purchasing team when a supplier accepts a Purchase Order.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0014_po_acknowledged_email_template"
down_revision: Union[str, None] = "0013_asn_created_email_template"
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
        "process_key": "purchase_order",
        "mail_key": "PO.2",
        "mail_label": "Purchase Order Acknowledged",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Order Confirmed · Acknowledged by Supplier",
        "status_strip_tone": "ok",
        "subject": "Purchase Order {{po_number}} Acknowledged by {{vendor_name}}",
        "preheader": "Supplier {{vendor_name}} has accepted and acknowledged Purchase Order {{po_number}}.",
        "heading": "Purchase Order {{po_number}} Acknowledged",
        "intro": "Dear Purchasing Team,\n\nPurchase Order {{po_number}} has been acknowledged and accepted by {{vendor_name}}.",
        "detail_rows": json.dumps([
            ["PO Number", "{{po_number}}"],
            ["Vendor Name", "{{vendor_name}}"],
            ["PO Date", "{{po_date}}"],
            ["Promised Delivery Date", "{{promised_delivery_date}}"],
            ["Acknowledged By", "{{acknowledged_by}}"],
            ["Acknowledgement Date", "{{ack_date}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Confirmed Order Lines",
                "columns": [
                    {"header": "Item Code", "value_template": "{{item_code}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "Confirmed Qty", "value_template": "{{confirmed_qty}}"},
                    {"header": "Unit Price", "value_template": "{{unit_price}}"},
                    {"header": "Promised Date", "value_template": "{{promised_date}}"},
                ],
            }
        ]),
        "cta_label": "View Purchase Order",
        "cta_url": "{{portal_url}}/purchase-orders",
        "outro": "You can review the confirmed order details and track delivery schedules in your portal.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "po_number": "PO-2026-0142",
            "vendor_name": "Kite Polymers Pvt Ltd",
            "po_date": "2026-09-11",
            "promised_delivery_date": "2026-09-28",
            "acknowledged_by": "Siddanagouda P",
            "ack_date": "2026-09-15 11:30 AM",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"item_code": "SKU-88213", "description": "Hex Bolt M8x40", "confirmed_qty": "500 PCS", "unit_price": "12.50 INR", "promised_date": "2026-09-28"},
                {"item_code": "SKU-91027", "description": "Washer M8", "confirmed_qty": "1000 PCS", "unit_price": "1.20 INR", "promised_date": "2026-09-28"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'PO.2'")
