"""add PR.2 (Purchase Requisition Created) email template

Revision ID: 0012_pr_created_email_template
Revises: 0013_support_desk_email_templates
Create Date: 2026-09-11

Adds mail_key "PR.2" for Purchase Requisition creation notifications sent to
workflow members/approvers. Includes header metadata detail rows and a dynamic
line-items table block for requisitioned items.

Rebased onto 0013_support_desk_email_templates (not 0011) at merge time: this
whole chain (0012-0019 here, through c280fd188803) was built in a branch that
forked from 0011 independently of 0013, which was built and applied to
production separately. Both chains start from 0011, so merging them as-is
would leave two heads; this is the one edit needed to make them linear again,
in the order they were actually applied.
"""
from typing import Sequence, Union
import json

# pyrefly: ignore [missing-import]
import sqlalchemy as sa
from alembic import op

revision: str = "0012_pr_created_email_template"
down_revision: Union[str, None] = "0013_support_desk_email_templates"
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
        "process_key": "purchase_requisition",
        "mail_key": "PR.2",
        "mail_label": "Purchase Requisition Created",
        "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
        "reply_to": None,
        "status_strip_text": "Action Needed · New PR Submitted",
        "status_strip_tone": "info",
        "subject": "New Purchase Requisition {{pr_number}} Created",
        "preheader": "A new Purchase Requisition has been submitted for approval.",
        "heading": "Purchase Requisition {{pr_number}}",
        "intro": "Dear Approver,\n\nA new Purchase Requisition {{pr_number}} has been created by {{employee_name}} ({{department}}) and requires workflow review.",
        "detail_rows": json.dumps([
            ["PR Number", "{{pr_number}}"],
            ["Submitted By", "{{employee_name}}"],
            ["Department", "{{department}}"],
            ["Required Date", "{{required_date}}"],
            ["Estimated Total", "{{estimated_total}} {{currency}}"],
        ]),
        "table_blocks": json.dumps([
            {
                "list_variable": "line_items",
                "title": "Requisition Line Items",
                "columns": [
                    {"header": "Item Code", "value_template": "{{item_code}}"},
                    {"header": "Description", "value_template": "{{description}}"},
                    {"header": "Quantity", "value_template": "{{quantity}}"},
                    {"header": "Est. Unit Cost", "value_template": "{{unit_cost}}"},
                    {"header": "Est. Total Cost", "value_template": "{{total_cost}}"},
                ],
            }
        ]),
        "cta_label": "Review Requisition",
        "cta_url": "{{portal_url}}/requests",
        "outro": "Please sign in to your workflow portal to review and take action on this requisition.",
        "footer_id": footer_id,
        "sample_data": json.dumps({
            "pr_number": "PR-2026-0089",
            "employee_name": "Rahul Sharma",
            "department": "Mechanical Engineering",
            "required_date": "2026-09-25",
            "currency": "INR",
            "estimated_total": "45000.00",
            "portal_url": "http://localhost:5173",
            "company_name": "Ankit Aerospace Private Limited",
            "line_items": [
                {"item_code": "SKU-77123", "description": "Titanium Fastener Bolts", "quantity": "200 PCS", "unit_cost": "150.00", "total_cost": "30000.00"},
                {"item_code": "SKU-77124", "description": "High-Temp Gasket Seal", "quantity": "50 PCS", "unit_cost": "300.00", "total_cost": "15000.00"},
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
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key = 'PR.2'")
