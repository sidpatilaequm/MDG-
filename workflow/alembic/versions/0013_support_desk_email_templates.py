"""add ST.1-ST.4 email templates for the vendor support desk

Revision ID: 0013_support_desk_email_templates
Revises: 0012_email_send_log
Create Date: 2026-10-07

The support desk (backend_java service/support/SupportDeskService) sent its four
notifications as plain text via EmailService.sendSimpleEmailToUserId instead of
through this template system. This adds the four as proper admin-editable
templates and backend_java is updated to call WorkflowEmailClient.trigger(...)
with these mail_keys instead.

  - ST.1 "New support ticket" -- to the manager (or whoever notifyGroup would
    otherwise pick) when a ticket is raised or transferred into a group.
  - ST.2 "Ticket assigned to you" -- to the employee a manager just assigned
    a ticket to, with the manager's note.
  - ST.3 "Reply on your ticket" -- to the vendor when staff reply.
  - ST.4 "Your ticket was resolved" -- to the vendor when staff resolve it.

ST.1/ST.2 are internal (staff), so they get no footer. ST.3/ST.4 go to
vendors, so they reuse "Supplier footer" the same way PR.1/PO.1 do.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0013_support_desk_email_templates"
down_revision: Union[str, None] = "0012_email_send_log"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA = "multimedia_governance"


def upgrade() -> None:
    conn = op.get_bind()
    import json

    footer_row = conn.execute(
        sa.text(f"SELECT id FROM {SCHEMA}.email_footers WHERE name = :name"),
        {"name": "Supplier footer"},
    ).first()
    footer_id = footer_row[0] if footer_row else None

    sample_ticket = {
        "ticket_no": "SUP-00042", "subject": "Invoice INV-2026-0317 not yet paid",
        "request_type": "Payment status", "priority": "High",
        "raised_by": "Ravi Iyer, Apex Components Pvt Ltd", "reference_number": "INV-2026-0317",
        "description": "This invoice was submitted three weeks ago and payment is overdue.",
    }

    templates = [
        {
            "process_key": "support_desk",
            "mail_key": "ST.1",
            "mail_label": "New support ticket",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "New ticket · {{priority}}",
            "status_strip_tone": "info",
            "subject": "New support ticket {{ticket_no}}: {{subject}}",
            "preheader": "A vendor has raised a ticket that needs assigning.",
            "heading": "A new support ticket needs assigning",
            "intro": "{{raised_by}} raised this ticket:\n\n{{description}}",
            "detail_rows": json.dumps([
                ["Ticket", "{{ticket_no}}"],
                ["About", "{{request_type}}"],
                ["Priority", "{{priority}}"],
                ["Reference", "{{reference_number}}"],
            ]),
            "cta_label": "Open the support desk",
            "cta_url": "{{portal_url}}/employee/dashboard",
            "outro": "Take it yourself, or assign it to whoever should work it.",
            "footer_id": None,
            "sample_data": json.dumps(sample_ticket),
        },
        {
            "process_key": "support_desk",
            "mail_key": "ST.2",
            "mail_label": "Ticket assigned to you",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "Assigned to you · {{priority}}",
            "status_strip_tone": "info",
            "subject": "Assigned to you: {{ticket_no}}: {{subject}}",
            "preheader": "{{manager_name}} assigned you a support ticket.",
            "heading": "{{manager_name}} assigned you this ticket",
            "intro": "Note from {{manager_name}}: {{note}}\n\nRaised by {{raised_by}}:\n\n{{description}}",
            "detail_rows": json.dumps([
                ["Ticket", "{{ticket_no}}"],
                ["About", "{{request_type}}"],
                ["Priority", "{{priority}}"],
                ["Reference", "{{reference_number}}"],
            ]),
            "cta_label": "Open the support desk",
            "cta_url": "{{portal_url}}/employee/dashboard",
            "outro": None,
            "footer_id": None,
            "sample_data": json.dumps({**sample_ticket, "manager_name": "Kartika Swami", "note": "Please check with AP before replying."}),
        },
        {
            "process_key": "support_desk",
            "mail_key": "ST.3",
            "mail_label": "Reply on your ticket",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "Reply from our team",
            "status_strip_tone": "info",
            "subject": "Update on {{ticket_no}}: {{subject}}",
            "preheader": "{{staff_name}} replied to your support ticket.",
            "heading": "{{staff_name}} replied to your ticket",
            "intro": "{{reply_text}}",
            "detail_rows": json.dumps([["Ticket", "{{ticket_no}}"]]),
            "cta_label": "Open the ticket",
            "cta_url": "{{portal_url}}/vendor/dashboard",
            "outro": "Reply from the support desk any time to continue this ticket.",
            "footer_id": footer_id,
            "sample_data": json.dumps({
                "ticket_no": sample_ticket["ticket_no"], "subject": sample_ticket["subject"],
                "staff_name": "Meera Nair", "reply_text": "We've checked with Accounts Payable — payment is scheduled for Friday.",
            }),
        },
        {
            "process_key": "support_desk",
            "mail_key": "ST.4",
            "mail_label": "Your ticket was resolved",
            "from_address": "Ankit Aerospace Private Limited <no-reply@nexdsupportal.in>",
            "reply_to": None,
            "status_strip_text": "Resolved",
            "status_strip_tone": "ok",
            "subject": "Resolved: {{ticket_no}}: {{subject}}",
            "preheader": "{{staff_name}} marked your ticket resolved.",
            "heading": "Your ticket has been resolved",
            "intro": "{{staff_name}} says:\n\n{{resolution_text}}",
            "detail_rows": json.dumps([["Ticket", "{{ticket_no}}"]]),
            "cta_label": "Confirm or reopen it",
            "cta_url": "{{portal_url}}/vendor/dashboard",
            "outro": "If this isn't right, reply to the ticket and it will reopen.",
            "footer_id": footer_id,
            "sample_data": json.dumps({
                "ticket_no": sample_ticket["ticket_no"], "subject": sample_ticket["subject"],
                "staff_name": "Meera Nair", "resolution_text": "Payment was released on 14 Oct and should reflect in 2-3 working days.",
            }),
        },
    ]

    for t in templates:
        existing = conn.execute(
            sa.text(f"SELECT id FROM {SCHEMA}.email_templates WHERE mail_key = :mail_key"),
            {"mail_key": t["mail_key"]},
        ).first()
        if existing:
            continue
        conn.execute(
            sa.text(f"""
                INSERT INTO {SCHEMA}.email_templates
                    (process_key, mail_key, mail_label, enabled, from_address, reply_to,
                     status_strip_text, status_strip_tone, subject, preheader, heading, intro,
                     detail_rows, cta_label, cta_url, outro, footer_id, sample_data)
                VALUES
                    (:process_key, :mail_key, :mail_label, 1, :from_address, :reply_to,
                     :status_strip_text, :status_strip_tone, :subject, :preheader, :heading, :intro,
                     :detail_rows, :cta_label, :cta_url, :outro, :footer_id, :sample_data)
            """),
            t,
        )


def downgrade() -> None:
    op.execute(f"DELETE FROM {SCHEMA}.email_templates WHERE mail_key IN ('ST.1', 'ST.2', 'ST.3', 'ST.4')")
