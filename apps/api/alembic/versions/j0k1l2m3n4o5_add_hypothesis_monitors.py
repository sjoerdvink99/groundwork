"""add hypothesis monitors

Revision ID: j0k1l2m3n4o5
Revises: i9j0k1l2m3n4
Create Date: 2026-04-18 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TIMESTAMP, UUID

revision = "j0k1l2m3n4o5"
down_revision = "i9j0k1l2m3n4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "hypothesis_monitors",
        sa.Column("id", UUID(), nullable=False),
        sa.Column("corpus_id", UUID(), nullable=False),
        sa.Column("claim_text", sa.Text(), nullable=False),
        sa.Column("direction", sa.Text(), nullable=False, server_default="either"),
        sa.Column("match_threshold", sa.REAL(), nullable=False, server_default="0.7"),
        sa.Column("status", sa.Text(), nullable=False, server_default="active"),
        sa.Column("created_at", TIMESTAMP(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["corpus_id"], ["corpora.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_hypothesis_monitors_corpus_id", "hypothesis_monitors", ["corpus_id"])

    op.create_table(
        "monitor_alerts",
        sa.Column("id", UUID(), nullable=False),
        sa.Column("monitor_id", UUID(), nullable=False),
        sa.Column("grounds_id", UUID(), nullable=False),
        sa.Column("match_score", sa.REAL(), nullable=False),
        sa.Column("direction", sa.Text(), nullable=False, server_default="confirming"),
        sa.Column("triggered_at", TIMESTAMP(timezone=True), nullable=False),
        sa.Column("acknowledged", sa.Boolean(), nullable=False, server_default="false"),
        sa.ForeignKeyConstraint(["monitor_id"], ["hypothesis_monitors.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["grounds_id"], ["grounds.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_monitor_alerts_monitor_id", "monitor_alerts", ["monitor_id"])


def downgrade() -> None:
    op.drop_index("ix_monitor_alerts_monitor_id", "monitor_alerts")
    op.drop_table("monitor_alerts")
    op.drop_index("ix_hypothesis_monitors_corpus_id", "hypothesis_monitors")
    op.drop_table("hypothesis_monitors")
