"""add community_summaries table

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-04-17 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, TIMESTAMP, UUID

revision: str = "f6a7b8c9d0e1"
down_revision: str | None = "e5f6a7b8c9d0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "community_summaries",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "corpus_id",
            UUID(as_uuid=True),
            sa.ForeignKey("corpora.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("argument_ids", JSONB(), nullable=False, server_default="[]"),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("main_claim", sa.Text(), nullable=False, server_default=""),
        sa.Column("shared_warrant_theme", sa.Text(), nullable=False, server_default=""),
        sa.Column(
            "representative_argument_id",
            UUID(as_uuid=True),
            sa.ForeignKey("arguments.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("argument_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            TIMESTAMP(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_community_summaries_corpus_id",
        "community_summaries",
        ["corpus_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_community_summaries_corpus_id", table_name="community_summaries")
    op.drop_table("community_summaries")
