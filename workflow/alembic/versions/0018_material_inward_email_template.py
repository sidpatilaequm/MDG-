"""add GE.2 (Material Inward Verification Completed) email template

Revision ID: 0018_material_inward_email_template
Revises: 0017_pr_acknowledged_email_template
Create Date: 2026-09-15

Adds mail_key "GE.2" for Material Inward verification and stores receipt notifications.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0018_material_inward_email_template"
down_revision: Union[str, None] = "0017_pr_acknowledged_email_template"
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
        "process_key": "gate_entry",
        "mail_key": "GE.2",
        "mail_label": "Material Inward Verification Completed",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Material Inward Completed · Received at Stores",
        "status_strip_tone": "success",
        "subject": "Material Inward Completed — ASN {{asn_number}} / GE {{gate_pass_number}}",
        "preheader": "Material inward verification has been completed at warehouse for ASN {{asn_number}}.",
        "heading": "Material Inward Verification — {{asn_number}}",
        "intro": "Dear Team,\n\nMaterial inward physical verification and stores entry has been completed for consignment received under ASN {{asn_number}}.",
        "detail_rows": json.dumps([
            ["ASN Number", "{{asn_number}}"],
            ["Gate Pass Number", "{{gate_pass_number}}"],
            ["PO Number", "{{po_number}}"],
            ["Vendor Name", "{{vendor_name}}"],
            ["Store Location", "{{warehouse_location}}"],
            ["Verified By", "{{verified_by}}"],
            ["Inward Date", "{{inward_date}}"],
            ["Total Packages Received", "{{packages_received}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Inward Verified Line Items",
                "columns": [
                    {"header": "Line #", "value_template": "{{line_no}}"},
                    {"header": "Item / Part #", "value_template": "{{part_number}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "Shipped Qty", "value_template": "{{quantity_shipped}} {{uom}}"},
                    {"header": "Received Qty", "value_template": "{{quantity_received}} {{uom}}"},
                    {"header": "Discrepancy", "value_template": "{{discrepancy}}"},
                ],
            }
        ]),
        "cta_label": "View Inward Record",
        "cta_url": "{{portal_url}}/material-inward",
        "outro": "Quality Control (QC) inspection team will be notified for incoming inspection clearance.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "asn_number": "ASN-2026-00112",
            "gate_pass_number": "GE-20260915-011",
            "po_number": "1001132",
            "vendor_name": "Kite Polymers Pvt Ltd",
            "warehouse_location": "Main Warehouse - Bay 04",
            "verified_by": "Ramesh Officer (Stores Dept)",
            "inward_date": "2026-09-15 12:00 PM",
            "packages_received": "5",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"line_no": "1", "part_number": "AA-BRK-1042", "description": "Bracket, wing rib LH", "quantity_shipped": "200", "quantity_received": "200", "uom": "PCS", "discrepancy": "None"},
                {"line_no": "2", "part_number": "AA-SEA-3390", "description": "Seal, hydraulic 32 mm", "quantity_shipped": "50", "quantity_received": "50", "uom": "PCS", "discrepancy": "None"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'GE.2'")
