import asyncio
import uuid
from datetime import UTC, datetime
from typing import Protocol

from celery import chain, chord, group
from groundwork_shared.enums import PipelineStage
from groundwork_shared.llm import MODEL_ERRORS, describe_failure
from groundwork_shared.models import PipelineRunModel
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.progress import publish_run_failed, publish_run_progress
from groundwork_worker.tasks.cluster import cluster_claims
from groundwork_worker.tasks.communities import build_communities
from groundwork_worker.tasks.complete import complete_run
from groundwork_worker.tasks.corefer import merge_coreferent_claims
from groundwork_worker.tasks.embed import embed_arguments
from groundwork_worker.tasks.extract import extract_arguments
from groundwork_worker.tasks.ground import ground_check
from groundwork_worker.tasks.parse import parse_document
from groundwork_worker.tasks.project import project_corpus
from groundwork_worker.tasks.relate import detect_relations
from groundwork_worker.tasks.resolve_temporal import resolve_temporal
from groundwork_worker.tasks.segment import segment_document
from groundwork_worker.tasks.similarities import compute_warrant_similarities
from groundwork_worker.tasks.verify import verify_warrants


class FailedRequest(Protocol):
    task: str


@celery_app.task(name="groundwork_worker.tasks.orchestrate.run_pipeline", bind=True)
def run_pipeline(
    self,
    run_id: str,
    corpus_id: str,
    document_ids: list[str],
    session_id: str | None = None,
) -> dict:
    asyncio.run(_init_run(run_id, len(document_ids)))
    publish_run_progress(run_id, PipelineStage.PARSING, 0.0)

    doc_chains = []
    for doc_id in document_ids:
        doc_chain = chain(
            parse_document.s(run_id, corpus_id, doc_id),
            segment_document.s(run_id, corpus_id, doc_id),
            extract_arguments.s(run_id, corpus_id, doc_id, session_id),
            verify_warrants.s(run_id, corpus_id, doc_id, session_id),
            ground_check.s(run_id, corpus_id, doc_id, session_id),
            embed_arguments.s(run_id, corpus_id, doc_id),
        )
        doc_chain.link_error(fail_pipeline.s(run_id))
        doc_chains.append(doc_chain)

    corpus_chain = chain(
        merge_coreferent_claims.si(run_id, corpus_id, session_id),
        compute_warrant_similarities.si(run_id, corpus_id),
        cluster_claims.si(run_id, corpus_id, session_id),
        detect_relations.si(run_id, corpus_id, session_id),
        build_communities.si(run_id, corpus_id, session_id),
        resolve_temporal.si(run_id, corpus_id),
        project_corpus.si(run_id, corpus_id),
        complete_run.si(run_id, corpus_id),
    )
    corpus_chain.link_error(fail_pipeline.s(run_id))

    chord(group(doc_chains))(corpus_chain)

    return {"run_id": run_id, "status": "dispatched"}


@celery_app.task(name="groundwork_worker.tasks.orchestrate.fail_pipeline")
def fail_pipeline(request: FailedRequest, exc: Exception, traceback: object, run_id: str) -> None:
    stage = request.task.rsplit(".", 1)[-1]
    cause = describe_failure(exc) if isinstance(exc, MODEL_ERRORS) else type(exc).__name__
    message = f"{stage} failed: {cause}"
    asyncio.run(_mark_failed(run_id, message))
    publish_run_failed(run_id, message)


async def _init_run(run_id: str, total_docs: int) -> None:
    async with get_session() as session:
        async with session.begin():
            result = await session.execute(
                select(PipelineRunModel).where(PipelineRunModel.id == uuid.UUID(run_id))
            )
            run = result.scalar_one_or_none()
            if run:
                run.total_documents = total_docs
                run.stage = str(PipelineStage.PARSING)


async def _mark_failed(run_id: str, error_message: str) -> None:
    async with get_session() as session:
        async with session.begin():
            result = await session.execute(
                select(PipelineRunModel).where(PipelineRunModel.id == uuid.UUID(run_id))
            )
            run = result.scalar_one_or_none()
            if run:
                run.stage = str(PipelineStage.FAILED)
                run.error_message = error_message
                run.completed_at = datetime.now(UTC)
