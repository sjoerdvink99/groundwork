"""rename meta to interpretive

Revision ID: b2c1d3e4f5a6
Revises: ab7bfee62a33
Create Date: 2026-04-15 14:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "b2c1d3e4f5a6"
down_revision: str | None = "ab7bfee62a33"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE claims SET claim_type = 'interpretive' WHERE claim_type = 'meta'")


def downgrade() -> None:
    op.execute("UPDATE claims SET claim_type = 'meta' WHERE claim_type = 'interpretive'")
