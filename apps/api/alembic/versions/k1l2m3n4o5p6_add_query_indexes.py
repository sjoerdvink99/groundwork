"""add query indexes

Revision ID: k1l2m3n4o5p6
Revises: j0k1l2m3n4o5
Create Date: 2026-04-29 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "k1l2m3n4o5p6"
down_revision: str | None = "j0k1l2m3n4o5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_warrants_validation_status", "warrants", ["validation_status"])
    op.create_index("ix_claims_valid_until", "claims", ["valid_until"])
    op.create_index("ix_rebuttals_target_warrant_id", "rebuttals", ["target_warrant_id"])


def downgrade() -> None:
    op.drop_index("ix_rebuttals_target_warrant_id", table_name="rebuttals")
    op.drop_index("ix_claims_valid_until", table_name="claims")
    op.drop_index("ix_warrants_validation_status", table_name="warrants")
