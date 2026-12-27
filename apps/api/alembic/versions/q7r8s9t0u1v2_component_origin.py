"""component origin, arguments without a segment, optional subtypes

Revision ID: q7r8s9t0u1v2
Revises: p6q7r8s9t0u1

An analyst can label a passage the extraction missed. A label records its origin, belongs to no
extraction segment, and leaves the subtype open when nobody has stated one.
"""

import sqlalchemy as sa
from alembic import op

revision: str = "q7r8s9t0u1v2"
down_revision: str | None = "p6q7r8s9t0u1"
branch_labels: str | None = None
depends_on: str | None = None

_COMPONENT_TABLES = ("claims", "grounds", "warrants", "backings", "qualifiers", "rebuttals")
_SUBTYPES = (
    ("claims", "claim_type"),
    ("grounds", "grounds_type"),
    ("warrants", "warrant_type"),
    ("qualifiers", "strength"),
)


def upgrade() -> None:
    for table in _COMPONENT_TABLES:
        op.add_column(
            table, sa.Column("origin", sa.Text(), nullable=False, server_default="extracted")
        )
    for table, column in _SUBTYPES:
        op.alter_column(table, column, existing_type=sa.Text(), nullable=True)
    op.alter_column("arguments", "segment_id", existing_type=sa.UUID(), nullable=True)


def downgrade() -> None:
    op.execute("DELETE FROM arguments WHERE segment_id IS NULL")
    for table in reversed(_COMPONENT_TABLES):
        op.execute(f"DELETE FROM {table} WHERE origin = 'annotated'")
    op.alter_column("arguments", "segment_id", existing_type=sa.UUID(), nullable=False)
    for table, column in _SUBTYPES:
        op.alter_column(table, column, existing_type=sa.Text(), nullable=False)
    for table in _COMPONENT_TABLES:
        op.drop_column(table, "origin")
