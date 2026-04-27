"""add temporal fields

Revision ID: i9j0k1l2m3n4
Revises: h8i9j0k1l2m3
Create Date: 2026-04-17 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

revision = "i9j0k1l2m3n4"
down_revision = "h8i9j0k1l2m3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("publication_date", sa.Date(), nullable=True))
    op.add_column(
        "documents",
        sa.Column("retraction_status", sa.Text(), nullable=False, server_default="active"),
    )
    op.add_column("documents", sa.Column("retraction_date", sa.Date(), nullable=True))

    op.add_column("claims", sa.Column("valid_from", sa.Date(), nullable=True))
    op.add_column("claims", sa.Column("valid_until", sa.Date(), nullable=True))

    op.add_column("warrants", sa.Column("valid_from", sa.Date(), nullable=True))
    op.add_column("warrants", sa.Column("valid_until", sa.Date(), nullable=True))
    op.add_column("warrants", sa.Column("temporal_scope_text", sa.Text(), nullable=True))

    op.add_column("grounds", sa.Column("valid_from", sa.Date(), nullable=True))
    op.add_column("grounds", sa.Column("valid_until", sa.Date(), nullable=True))

    op.add_column("backings", sa.Column("valid_from", sa.Date(), nullable=True))
    op.add_column("backings", sa.Column("valid_until", sa.Date(), nullable=True))

    op.add_column("rebuttals", sa.Column("introduced_at", sa.Date(), nullable=True))

    op.add_column(
        "quality_scores",
        sa.Column("temporal_currency", sa.REAL(), nullable=False, server_default="1.0"),
    )


def downgrade() -> None:
    op.drop_column("quality_scores", "temporal_currency")
    op.drop_column("rebuttals", "introduced_at")
    op.drop_column("backings", "valid_until")
    op.drop_column("backings", "valid_from")
    op.drop_column("grounds", "valid_until")
    op.drop_column("grounds", "valid_from")
    op.drop_column("warrants", "temporal_scope_text")
    op.drop_column("warrants", "valid_until")
    op.drop_column("warrants", "valid_from")
    op.drop_column("claims", "valid_until")
    op.drop_column("claims", "valid_from")
    op.drop_column("documents", "retraction_date")
    op.drop_column("documents", "retraction_status")
    op.drop_column("documents", "publication_date")
