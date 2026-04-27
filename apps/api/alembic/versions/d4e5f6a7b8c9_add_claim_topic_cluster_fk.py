"""add claim topic_cluster_id foreign key

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-04-16 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "d4e5f6a7b8c9"
down_revision: str | None = "c3d4e5f6a7b8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "DELETE FROM claims WHERE topic_cluster_id IS NOT NULL AND topic_cluster_id NOT IN (SELECT id FROM topic_clusters)"
    )
    op.create_foreign_key(
        "fk_claims_topic_cluster_id",
        "claims",
        "topic_clusters",
        ["topic_cluster_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_claims_topic_cluster_id", "claims", type_="foreignkey")
