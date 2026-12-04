"""add GE.1 (Gate Entry Pass Issued) email template

Revision ID: 0015_gate_entry_email_template
Revises: 0014_po_acknowledged_email_template
Create Date: 2026-09-15

Adds mail_key "GE.1" for Gate Entry Pass issuance notifications sent to stores
and security team upon vehicle inward arrival.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0015_gate_entry_email_template"
down_revision: Union[str, None] = "0014_po_acknowledged_email_template"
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
        "mail_key": "GE.1",
        "mail_label": "Gate Entry Pass Issued",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Material Inward · Gate Entry Allowed",
        "status_strip_tone": "ok",
        "subject": "Gate Entry Pass {{gate_pass_number}} Issued for Vehicle {{vehicle_number}}",
        "preheader": "Material inward gate pass {{gate_pass_number}} has been created upon vehicle arrival.",
        "heading": "Gate Entry Pass {{gate_pass_number}}",
        "intro": "Dear Stores & Security Team,\n\nVehicle {{vehicle_number}} carrying consignment for ASN {{asn_number}} has arrived at security gate and entry pass {{gate_pass_number}} has been issued.",
        "detail_rows": json.dumps([
            ["Gate Pass Number", "{{gate_pass_number}}"],
            ["ASN Number", "{{asn_number}}"],
            ["Vendor Name", "{{vendor_name}}"],
            ["Vehicle Number", "{{vehicle_number}}"],
            ["Driver Name / Phone", "{{driver_info}}"],
            ["Security Guard / By", "{{issued_by}}"],
            ["Entry In-Time", "{{in_time}}"],
            ["No. of Packages Received", "{{no_of_packages}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Gate Inward Verified Items",
                "columns": [
                    {"header": "Part #", "value_template": "{{part_number}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "ASN Qty", "value_template": "{{asn_quantity}}"},
                    {"header": "Verified Qty", "value_template": "{{verified_quantity}}"},
                    {"header": "Status", "value_template": "{{line_status}}"},
                ],
            }
        ]),
        "cta_label": "View Material Inward",
        "cta_url": "{{portal_url}}/material-inward",
        "outro": "Please proceed with material inward verification and quality inspection.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "gate_pass_number": "GE-20260915-011",
            "asn_number": "ASN-2026-00112",
            "vendor_name": "Kite Polymers Pvt Ltd",
            "vehicle_number": "MH-25-AB-8956",
            "driver_info": "Ramesh Kumar (9876543210)",
            "issued_by": "Gate Security Guard #2",
            "in_time": "2026-09-15 11:15 AM",
            "no_of_packages": "5",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"part_number": "AA-BRK-1042", "description": "Bracket, wing rib LH", "asn_quantity": "200 PCS", "verified_quantity": "200 PCS", "line_status": "MATCHED"},
                {"part_number": "AA-SEA-3390", "description": "Seal, hydraulic 32 mm", "asn_quantity": "50 PCS", "verified_quantity": "50 PCS", "line_status": "MATCHED"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'GE.1'")
