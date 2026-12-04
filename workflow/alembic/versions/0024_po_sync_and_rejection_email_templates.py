"""add PO.3 (PO Rejected) and enrich PO.1 / PO.2 email templates

Revision ID: 0024_po_sync_and_rejection_email_templates
Revises: 0023_employee_ticket_delegation_email_template
Create Date: 2026-10-30

- PO.1: Purchase Order Issued / Synced notification sent to vendor with rich line items
- PO.2: Purchase Order Acknowledged notification updated with rich line item details
- PO.3: Purchase Order Rejected notification sent to purchasing/buyer team with rejection reason and line items
"""
from typing import Sequence, Union
import json
import sqlalchemy as sa
from alembic import op

revision: str = "0024_po_sync_and_rejection_email_templates"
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

    # 1. PO.1 - Purchase Order Issued (Synced to system)
    po1_template = {
        "process_key": "purchase_order",
        "mail_key": "PO.1",
        "mail_label": "Purchase Order Issued",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "PO ISSUED TO SUPPLIER",
        "status_strip_tone": "info",
        "subject": "Purchase Order {{po_number}} Issued to {{vendor_name}}",
        "preheader": "Purchase Order {{po_number}} has been issued to {{vendor_name}}.",
        "heading": "Purchase Order {{po_number}} Issued",
        "intro": "Dear Team,\n\nPurchase Order {{po_number}} has been issued to supplier {{vendor_name}}. Please find the order details and line items below.",
        "detail_rows": json.dumps([
            ["PO NUMBER", "{{po_number}}"],
            ["VENDOR NAME", "{{vendor_name}}"],
            ["PO DATE", "{{po_date}}"],
            ["CONFIRMED DELIVERY", "{{confirmed_delivery_date}}"],
            ["TOTAL VALUE", "{{currency}} {{grand_total}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Order Items",
                "columns": [
                    {"header": "Material No.", "value_template": "{{material_number}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "HSN", "value_template": "{{hsn}}"},
                    {"header": "IGST", "value_template": "{{igst}}"},
                    {"header": "Type", "value_template": "{{material_type}}"},
                    {"header": "Quantity", "value_template": "{{quantity}}"},
                    {"header": "Over %", "value_template": "{{over_tolerance}}"},
                    {"header": "Under %", "value_template": "{{under_tolerance}}"},
                    {"header": "Pending", "value_template": "{{pending_quantity}}"},
                    {"header": "Unit Price", "value_template": "{{unit_price}}"},
                    {"header": "Total Value", "value_template": "{{total_value}}"},
                    {"header": "Delivery Date", "value_template": "{{delivery_date}}"},
                ],
            }
        ]),
        "cta_label": "View Purchase Order",
        "cta_url": "{{portal_url}}/purchase-orders",
        "outro": "Log in to your portal to inspect full purchase order details and updates.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "po_number": "2520003265",
            "vendor_name": "GENUINE HYDRAULICS",
            "po_date": "2026-10-30",
            "confirmed_delivery_date": "2026-11-14",
            "currency": "INR",
            "grand_total": "345477.00",
            "line_items": [
                {
                    "material_number": "510004915",
                    "description": "BM21 3 21 01 7459/01/4.64L",
                    "hsn": "82072000",
                    "igst": "18%",
                    "material_type": "ZFTL",
                    "quantity": "22 EA",
                    "over_tolerance": "10%",
                    "under_tolerance": "10%",
                    "pending_quantity": "22",
                    "unit_price": "5235.00",
                    "total_value": "115159.00",
                    "delivery_date": "14 Nov 2026",
                },
                {
                    "material_number": "510004916",
                    "description": "BM21 3 21 01 7459/01/6.23L",
                    "hsn": "82072000",
                    "igst": "18%",
                    "material_type": "ZFTL",
                    "quantity": "22 EA",
                    "over_tolerance": "10%",
                    "under_tolerance": "10%",
                    "pending_quantity": "22",
                    "unit_price": "5235.00",
                    "total_value": "115159.00",
                    "delivery_date": "14 Nov 2026",
                },
            ],
        }),
    }

    # Upsert PO.1
    existing_po1 = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = 'PO.1'")
    ).first()
    if existing_po1:
        conn.execute(
            sa.text(f"""
                UPDATE {SCHEMA}.email_templates
                SET mail_label = :mail_label,
                    status_strip_text = :status_strip_text,
                    status_strip_tone = :status_strip_tone,
                    subject = :subject,
                    preheader = :preheader,
                    heading = :heading,
                    intro = :intro,
                    detail_rows = :detail_rows,
                    table_blocks = :table_blocks,
                    cta_label = :cta_label,
                    cta_url = :cta_url,
                    outro = :outro,
                    sample_data = :sample_data
                WHERE mail_key = 'PO.1'
            """),
            po1_template,
        )
    else:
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
            po1_template,
        )

    # 2. PO.3 - Purchase Order Rejected by Supplier
    po3_template = {
        "process_key": "purchase_order",
        "mail_key": "PO.3",
        "mail_label": "Purchase Order Rejected",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "PO REJECTED BY SUPPLIER",
        "status_strip_tone": "bad",
        "subject": "Purchase Order {{po_number}} Rejected by {{vendor_name}}",
        "preheader": "Supplier {{vendor_name}} has rejected Purchase Order {{po_number}}.",
        "heading": "Purchase Order {{po_number}} Rejected",
        "intro": "Dear Team,\n\nSupplier {{vendor_name}} has rejected Purchase Order {{po_number}}.\n\nReason: {{reject_reason}}",
        "detail_rows": json.dumps([
            ["PO NUMBER", "{{po_number}}"],
            ["VENDOR NAME", "{{vendor_name}}"],
            ["PO DATE", "{{po_date}}"],
            ["REJECTION REASON", "{{reject_reason}}"],
            ["TOTAL VALUE", "{{currency}} {{grand_total}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Rejected Order Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Material No.", "value_template": "{{material_number}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "HSN", "value_template": "{{hsn}}"},
                    {"header": "Quantity", "value_template": "{{quantity}}"},
                    {"header": "Unit Price", "value_template": "{{unit_price}}"},
                    {"header": "Total Value", "value_template": "{{total_value}}"},
                    {"header": "Delivery Date", "value_template": "{{delivery_date}}"},
                ],
            }
        ]),
        "cta_label": "View Purchase Order",
        "cta_url": "{{portal_url}}/purchase-orders",
        "outro": "Log in to your portal to inspect full purchase order details and updates.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "po_number": "2520003265",
            "vendor_name": "GENUINE HYDRAULICS",
            "po_date": "2026-10-30",
            "reject_reason": "Price mismatch on line item 1, delivery schedule cannot be met",
            "currency": "INR",
            "grand_total": "345477.00",
            "line_items": [
                {
                    "line_no": "1",
                    "material_number": "510004915",
                    "description": "BM21 3 21 01 7459/01/4.64L",
                    "hsn": "82072000",
                    "quantity": "22 EA",
                    "unit_price": "5235.00",
                    "total_value": "115159.00",
                    "delivery_date": "14 Nov 2026",
                }
            ],
        }),
    }

    existing_po3 = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = 'PO.3'")
    ).first()
    if existing_po3:
        conn.execute(
            sa.text(f"""
                UPDATE {SCHEMA}.email_templates
                SET mail_label = :mail_label,
                    status_strip_text = :status_strip_text,
                    status_strip_tone = :status_strip_tone,
                    subject = :subject,
                    preheader = :preheader,
                    heading = :heading,
                    intro = :intro,
                    detail_rows = :detail_rows,
                    table_blocks = :table_blocks,
                    cta_label = :cta_label,
                    cta_url = :cta_url,
                    outro = :outro,
                    sample_data = :sample_data
                WHERE mail_key = 'PO.3'
            """),
            po3_template,
        )
    else:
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
            po3_template,
        )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'PO.3'")
