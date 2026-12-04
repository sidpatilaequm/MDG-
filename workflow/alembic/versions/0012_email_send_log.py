"""add email_send_log table

Revision ID: 0012_email_send_log
Revises: 0011_po_issued_email_template
Create Date: 2026-09-29

NotificationService.send_email already logs a failure via logger.error (picked up by Sentry/
Bugsink), but that's grouped by stack trace, not countable as "N emails failed this week, to
whom, why" -- which is what the founder-facing ops dashboard (backend_java) needs. This table is
written on every attempt (success and failure) through send_email, the single choke point every
email in this app goes through -- approver notifications, submitter result emails, standalone/
custom messages, and every Java-triggered templated email (ASN.1, PR.1, PO.1, VCR.2, etc.).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012_email_send_log"
down_revision: Union[str, None] = "0011_po_issued_email_template"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA = "multimedia_governance"


def upgrade() -> None:
    op.create_table(
        "email_send_log",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("recipient", sa.String(500)),
        sa.Column("subject", sa.String(500)),
        sa.Column("success", sa.Boolean, nullable=False),
        sa.Column("error", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema=SCHEMA,
    )
    op.create_index("idx_email_send_log_created_at", "email_send_log", ["created_at"], schema=SCHEMA)
    op.create_index("idx_email_send_log_success", "email_send_log", ["success"], schema=SCHEMA)


def downgrade() -> None:
    op.drop_index("idx_email_send_log_success", table_name="email_send_log", schema=SCHEMA)
    op.drop_index("idx_email_send_log_created_at", table_name="email_send_log", schema=SCHEMA)
    op.drop_table("email_send_log", schema=SCHEMA)
