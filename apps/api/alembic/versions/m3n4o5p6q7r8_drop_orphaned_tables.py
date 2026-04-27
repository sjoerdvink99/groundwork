"""drop orphaned workspace monitor validation_event tables

Revision ID: m3n4o5p6q7r8
Revises: l2m3n4o5p6q7
Create Date: 2026-06-13 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "m3n4o5p6q7r8"
down_revision: str | None = "l2m3n4o5p6q7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_index("ix_workspace_entries_workspace_id", table_name="workspace_entries")
    op.drop_table("workspace_entries")
    op.drop_table("workspaces")

    op.drop_index("ix_monitor_alerts_monitor_id", table_name="monitor_alerts")
    op.drop_table("monitor_alerts")
    op.drop_index("ix_hypothesis_monitors_corpus_id", table_name="hypothesis_monitors")
    op.drop_table("hypothesis_monitors")

    op.drop_index("ix_validation_events_argument_id", table_name="validation_events")
    op.drop_table("validation_events")


def downgrade() -> None:
    raise NotImplementedError(
        "downgrade not supported — these tables have been permanently retired"
    )
