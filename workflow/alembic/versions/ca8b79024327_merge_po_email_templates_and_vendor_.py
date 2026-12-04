"""merge PO email templates and vendor company-added email template heads

Revision ID: ca8b79024327
Revises: 0024_po_sync_and_rejection_email_templates, 0024_vendor_company_added_email_template
Create Date: 2026-10-31 10:02:05.403756

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'ca8b79024327'
down_revision: Union[str, None] = ('0024_po_sync_and_rejection_email_templates', '0024_vendor_company_added_email_template')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
