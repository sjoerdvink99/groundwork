"""add projection coords

Revision ID: l2m3n4o5p6q7
Revises: k1l2m3n4o5p6
Create Date: 2026-06-09 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "l2m3n4o5p6q7"
down_revision: str | None = "k1l2m3n4o5p6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("claims", "grounds", "warrants", "backings", "qualifiers", "rebuttals"):
        op.add_column(table, sa.Column("projection_x", sa.REAL(), nullable=True))
        op.add_column(table, sa.Column("projection_y", sa.REAL(), nullable=True))


def downgrade() -> None:
    for table in ("claims", "grounds", "warrants", "backings", "qualifiers", "rebuttals"):
        op.drop_column(table, "projection_y")
        op.drop_column(table, "projection_x")
