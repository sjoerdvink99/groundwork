"""drop llm confidence columns and quality_scores table

Revision ID: n4o5p6q7r8s9
Revises: m3n4o5p6q7r8
Create Date: 2026-07-08 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "n4o5p6q7r8s9"
down_revision: str | None = "m3n4o5p6q7r8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_index("ix_quality_scores_composite", table_name="quality_scores")
    op.drop_table("quality_scores")
    op.drop_column("claims", "confidence")
    op.drop_column("warrants", "confidence")
    op.drop_column("grounds", "grounding_score")
    op.drop_column("backings", "quality_score")


def downgrade() -> None:
    raise NotImplementedError(
        "downgrade not supported — numeric extraction scores have been permanently retired"
    )
