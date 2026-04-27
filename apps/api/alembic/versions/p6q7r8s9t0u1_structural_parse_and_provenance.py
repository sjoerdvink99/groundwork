"""structural parse, segments, component provenance, run metrics

Revision ID: p6q7r8s9t0u1
Revises: o5p6q7r8s9t0

Extraction now runs over a layout-aware block model, so every argument hangs off a
persisted segment and every component carries a verbatim quote anchored to document
offsets. Existing arguments predate both and are removed; corpora must be re-extracted.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "p6q7r8s9t0u1"
down_revision: str | None = "o5p6q7r8s9t0"
branch_labels: str | None = None
depends_on: str | None = None

_COMPONENT_TABLES = ("claims", "grounds", "warrants", "backings", "qualifiers", "rebuttals")


def upgrade() -> None:
    op.execute("DELETE FROM arguments")

    op.create_table(
        "document_blocks",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("document_id", sa.UUID(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("section_path", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("page_no", sa.Integer(), nullable=True),
        sa.Column("bbox", postgresql.JSONB(), nullable=True),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("self_ref", sa.Text(), nullable=False, server_default=""),
        sa.Column("table_data", postgresql.JSONB(), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("document_id", "ordinal"),
    )
    op.create_index("ix_document_blocks_document", "document_blocks", ["document_id", "ordinal"])

    op.create_table(
        "segments",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("document_id", sa.UUID(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("section_path", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("block_ids", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("passage_kind", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("document_id", "ordinal"),
    )
    op.create_index("ix_segments_document", "segments", ["document_id", "ordinal"])

    op.create_table(
        "run_metrics",
        sa.Column("run_id", sa.UUID(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("value", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["run_id"], ["pipeline_runs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("run_id", "key"),
    )

    op.add_column(
        "documents", sa.Column("page_count", sa.Integer(), nullable=False, server_default="0")
    )
    op.add_column(
        "pipeline_runs",
        sa.Column("metrics", postgresql.JSONB(), nullable=False, server_default="{}"),
    )

    op.drop_column("arguments", "source_span_start")
    op.drop_column("arguments", "source_span_end")
    op.drop_column("arguments", "source_span_text")
    op.add_column("arguments", sa.Column("segment_id", sa.UUID(), nullable=False))
    op.add_column("arguments", sa.Column("claim_key", sa.Text(), nullable=False))
    op.create_foreign_key(
        "fk_arguments_segment", "arguments", "segments", ["segment_id"], ["id"], ondelete="CASCADE"
    )
    op.create_unique_constraint(
        "uq_arguments_segment_claim", "arguments", ["segment_id", "claim_key"]
    )

    for table in _COMPONENT_TABLES:
        op.add_column(table, sa.Column("quote", sa.Text(), nullable=True))
        op.add_column(table, sa.Column("quote_start", sa.Integer(), nullable=True))
        op.add_column(table, sa.Column("quote_end", sa.Integer(), nullable=True))
        op.add_column(table, sa.Column("block_id", sa.UUID(), nullable=True))
        op.create_foreign_key(
            f"fk_{table}_block", table, "document_blocks", ["block_id"], ["id"], ondelete="SET NULL"
        )

    op.drop_column("claims", "source_doc_id")
    op.drop_column("claims", "source_span_start")
    op.drop_column("claims", "source_span_end")
    op.add_column(
        "claims",
        sa.Column("merged_quotes", postgresql.JSONB(), nullable=False, server_default="[]"),
    )

    op.drop_column("grounds", "source_doc_id")
    op.drop_column("grounds", "source_span_start")
    op.drop_column("grounds", "source_span_end")
    op.add_column("grounds", sa.Column("table_data", postgresql.JSONB(), nullable=True))

    op.drop_column("rebuttals", "source_doc_id")
    op.add_column("backings", sa.Column("source_document_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        "fk_backings_source_document",
        "backings",
        "documents",
        ["source_document_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.execute("DELETE FROM arguments")

    op.drop_constraint("fk_backings_source_document", "backings", type_="foreignkey")
    op.drop_column("backings", "source_document_id")
    op.add_column("rebuttals", sa.Column("source_doc_id", sa.UUID(), nullable=True))

    op.drop_column("grounds", "table_data")
    op.add_column("grounds", sa.Column("source_span_end", sa.Integer(), nullable=True))
    op.add_column("grounds", sa.Column("source_span_start", sa.Integer(), nullable=True))
    op.add_column("grounds", sa.Column("source_doc_id", sa.UUID(), nullable=True))

    op.drop_column("claims", "merged_quotes")
    op.add_column("claims", sa.Column("source_span_end", sa.Integer(), nullable=True))
    op.add_column("claims", sa.Column("source_span_start", sa.Integer(), nullable=True))
    op.add_column("claims", sa.Column("source_doc_id", sa.UUID(), nullable=True))

    for table in _COMPONENT_TABLES:
        op.drop_constraint(f"fk_{table}_block", table, type_="foreignkey")
        op.drop_column(table, "block_id")
        op.drop_column(table, "quote_end")
        op.drop_column(table, "quote_start")
        op.drop_column(table, "quote")

    op.drop_constraint("uq_arguments_segment_claim", "arguments", type_="unique")
    op.drop_constraint("fk_arguments_segment", "arguments", type_="foreignkey")
    op.drop_column("arguments", "claim_key")
    op.drop_column("arguments", "segment_id")
    op.add_column(
        "arguments", sa.Column("source_span_text", sa.Text(), nullable=False, server_default="")
    )
    op.add_column(
        "arguments", sa.Column("source_span_end", sa.Integer(), nullable=False, server_default="0")
    )
    op.add_column(
        "arguments",
        sa.Column("source_span_start", sa.Integer(), nullable=False, server_default="0"),
    )

    op.drop_column("pipeline_runs", "metrics")
    op.drop_column("documents", "page_count")

    op.drop_table("run_metrics")
    op.drop_index("ix_segments_document", table_name="segments")
    op.drop_table("segments")
    op.drop_index("ix_document_blocks_document", table_name="document_blocks")
    op.drop_table("document_blocks")
