"""add ASN.1 (Advance Shipment Notice Created) email template

Revision ID: 0013_asn_created_email_template
Revises: 0012_pr_created_email_template
Create Date: 2026-09-15

Adds mail_key "ASN.1" for Advance Shipment Notice creation notifications sent to
receiving/logistics team and stakeholders upon ASN creation.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0013_asn_created_email_template"
down_revision: Union[str, None] = "0012_pr_created_email_template"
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
        "process_key": "advance_shipment_notice",
        "mail_key": "ASN.1",
        "mail_label": "Advance Shipment Notice Created",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Shipment In Transit · ASN Created",
        "status_strip_tone": "info",
        "subject": "ASN {{asn_number}} Created — PO {{po_number}}",
        "preheader": "An Advance Shipment Notice has been created for Purchase Order {{po_number}}.",
        "heading": "Advance Shipment Notice {{asn_number}}",
        "intro": "Dear Team,\n\nAn Advance Shipment Notice ({{asn_number}}) has been created against Purchase Order {{po_number}} for {{vendor_name}}.",
        "detail_rows": json.dumps([
            ["ASN Number", "{{asn_number}}"],
            ["PO Number", "{{po_number}}"],
            ["Vendor Name", "{{vendor_name}}"],
            ["Invoice Number", "{{invoice_number}}"],
            ["Dispatch Date", "{{dispatch_date}}"],
            ["Expected Delivery", "{{expected_delivery}}"],
            ["Vehicle Number", "{{vehicle_number}}"],
            ["Transporter", "{{transporter}}"],
            ["No. of Packages", "{{no_of_packages}}"],
            ["Gross Weight", "{{gross_weight}} KG"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Shipped Line Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Item / Part #", "value_template": "{{part_number}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "Qty Shipped", "value_template": "{{quantity_shipped}} {{uom}}"},
                    {"header": "Heat / Batch #", "value_template": "{{batch_no}}"},
                ],
            }
        ]),
        "cta_label": "View ASN Details",
        "cta_url": "{{portal_url}}/asns",
        "outro": "Log in to your portal to inspect full consignment details and attached documents.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "asn_number": "ASN-2026-00112",
            "po_number": "1001132",
            "vendor_name": "Kite Polymers Pvt Ltd",
            "invoice_number": "INV-784512",
            "dispatch_date": "2026-09-15",
            "expected_delivery": "2026-09-17",
            "vehicle_number": "MH-25-AB-8956",
            "transporter": "VRL Logistics",
            "no_of_packages": "5",
            "gross_weight": "102.150",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"line_no": "1", "part_number": "AA-BRK-1042", "description": "Bracket, wing rib LH", "quantity_shipped": "200", "uom": "PCS", "batch_no": "HEAT-88712"},
                {"line_no": "2", "part_number": "AA-SEA-3390", "description": "Seal, hydraulic 32 mm", "quantity_shipped": "50", "uom": "PCS", "batch_no": "HEAT-99102"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'ASN.1'")
