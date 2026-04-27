"""add performance indexes

Revision ID: c3d4e5f6a7b8
Revises: b2c1d3e4f5a6
Create Date: 2026-04-16 00:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "c3d4e5f6a7b8"
down_revision: str | None = "b2c1d3e4f5a6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_documents_corpus_id", "documents", ["corpus_id"])
    op.create_index("ix_arguments_corpus_id", "arguments", ["corpus_id"])
    op.create_index("ix_arguments_document_id", "arguments", ["document_id"])
    op.create_index("ix_claims_argument_id", "claims", ["argument_id"])
    op.create_index("ix_claims_topic_cluster_id", "claims", ["topic_cluster_id"])
    op.create_index("ix_qualifiers_argument_id", "qualifiers", ["argument_id"])
    op.create_index("ix_grounds_argument_id", "grounds", ["argument_id"])
    op.create_index("ix_warrants_argument_id", "warrants", ["argument_id"])
    op.create_index("ix_backings_argument_id", "backings", ["argument_id"])
    op.create_index("ix_backings_warrant_id", "backings", ["warrant_id"])
    op.create_index("ix_rebuttals_argument_id", "rebuttals", ["argument_id"])
    op.create_index("ix_rebuttals_target_claim_id", "rebuttals", ["target_claim_id"])
    op.create_index(
        "ix_cross_doc_relations_source_argument_id",
        "cross_doc_relations",
        ["source_argument_id"],
    )
    op.create_index(
        "ix_cross_doc_relations_target_argument_id",
        "cross_doc_relations",
        ["target_argument_id"],
    )
    op.create_index(
        "ix_warrant_similarities_warrant_id_b",
        "warrant_similarities",
        ["warrant_id_b"],
    )
    op.create_index("ix_validation_events_argument_id", "validation_events", ["argument_id"])
    op.create_index("ix_quality_scores_composite", "quality_scores", ["composite"])
    op.create_index("ix_pipeline_runs_corpus_id", "pipeline_runs", ["corpus_id"])
    op.create_index("ix_topic_clusters_corpus_id", "topic_clusters", ["corpus_id"])


def downgrade() -> None:
    op.drop_index("ix_topic_clusters_corpus_id", table_name="topic_clusters")
    op.drop_index("ix_pipeline_runs_corpus_id", table_name="pipeline_runs")
    op.drop_index("ix_quality_scores_composite", table_name="quality_scores")
    op.drop_index("ix_validation_events_argument_id", table_name="validation_events")
    op.drop_index("ix_warrant_similarities_warrant_id_b", table_name="warrant_similarities")
    op.drop_index("ix_cross_doc_relations_target_argument_id", table_name="cross_doc_relations")
    op.drop_index("ix_cross_doc_relations_source_argument_id", table_name="cross_doc_relations")
    op.drop_index("ix_rebuttals_target_claim_id", table_name="rebuttals")
    op.drop_index("ix_rebuttals_argument_id", table_name="rebuttals")
    op.drop_index("ix_backings_warrant_id", table_name="backings")
    op.drop_index("ix_backings_argument_id", table_name="backings")
    op.drop_index("ix_warrants_argument_id", table_name="warrants")
    op.drop_index("ix_grounds_argument_id", table_name="grounds")
    op.drop_index("ix_qualifiers_argument_id", table_name="qualifiers")
    op.drop_index("ix_claims_topic_cluster_id", table_name="claims")
    op.drop_index("ix_claims_argument_id", table_name="claims")
    op.drop_index("ix_arguments_document_id", table_name="arguments")
    op.drop_index("ix_arguments_corpus_id", table_name="arguments")
    op.drop_index("ix_documents_corpus_id", table_name="documents")
