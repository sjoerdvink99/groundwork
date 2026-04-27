import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from groundwork_shared.channels import (
    RUN_HEARTBEAT_TTL_SECONDS,
    run_heartbeat_key,
    run_progress_channel,
)
from groundwork_shared.enums import LlmSlot, PipelineStage
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from groundwork.deps import LLM_SESSION_COOKIE, get_db
from groundwork.domain.entities import PipelineRunRead, PipelineTriggerRequest
from groundwork.domain.estimate import ExtractionEstimate
from groundwork.infrastructure.celery import get_celery_app, uncovered_queues
from groundwork.infrastructure.openai import resolve_slot
from groundwork.infrastructure.redis import get_redis
from groundwork.infrastructure.sse import redis_sse_stream
from groundwork.repositories.document import DocumentRepository
from groundwork.repositories.models import PipelineRunModel
from groundwork.repositories.pipeline import PipelineRepository
from groundwork.services.estimate import estimate_extraction

router = APIRouter(tags=["pipeline"])


def _run_to_read(run: PipelineRunModel, stalled: bool = False) -> PipelineRunRead:
    return PipelineRunRead(
        id=run.id,
        corpus_id=run.corpus_id,
        stage=PipelineStage(run.stage),
        progress=run.progress,
        total_documents=run.total_documents,
        processed_documents=run.processed_documents,
        error_message=run.error_message,
        started_at=run.started_at,
        completed_at=run.completed_at,
        stalled=stalled,
        metrics=run.metrics or {},
    )


async def _is_stalled(run: PipelineRunModel) -> bool:
    if PipelineStage(run.stage) in (PipelineStage.COMPLETED, PipelineStage.FAILED):
        return False
    try:
        return not await get_redis().exists(run_heartbeat_key(str(run.id)))
    except Exception:
        return False


@router.post(
    "/corpora/{corpus_id}/pipeline",
    response_model=PipelineRunRead,
    status_code=status.HTTP_202_ACCEPTED,
)
async def trigger_pipeline(
    corpus_id: uuid.UUID,
    http_request: Request,
    request: PipelineTriggerRequest = PipelineTriggerRequest(),
    db: AsyncSession = Depends(get_db),
) -> PipelineRunRead:
    doc_repo = DocumentRepository(db)
    docs = await doc_repo.list_by_corpus(corpus_id)
    if not docs:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No documents in corpus",
        )

    missing = uncovered_queues()
    if missing:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"No worker is consuming the {', '.join(sorted(missing))} queue(s). "
                "Start the worker with: make dev-worker"
            ),
        )

    pipeline_repo = PipelineRepository(db)
    run = await pipeline_repo.create_run(corpus_id, total_documents=len(docs))
    await get_redis().set(run_heartbeat_key(str(run.id)), "1", ex=RUN_HEARTBEAT_TTL_SECONDS)

    get_celery_app().send_task(
        "groundwork_worker.tasks.orchestrate.run_pipeline",
        args=[
            str(run.id),
            str(corpus_id),
            [str(d.id) for d in docs],
            http_request.cookies.get(LLM_SESSION_COOKIE),
        ],
    )

    return _run_to_read(run)


@router.get("/corpora/{corpus_id}/extraction-estimate")
async def extraction_estimate(
    corpus_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> ExtractionEstimate:
    return await estimate_extraction(
        corpus_id, resolve_slot(LlmSlot.EXTRACTION), DocumentRepository(db)
    )


@router.get("/corpora/{corpus_id}/pipeline/latest")
async def latest_pipeline_run(
    corpus_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> PipelineRunRead | None:
    run = await PipelineRepository(db).latest_run(corpus_id)
    return _run_to_read(run, await _is_stalled(run)) if run else None


@router.get("/pipeline/{run_id}", response_model=PipelineRunRead)
async def get_pipeline_run(
    run_id: uuid.UUID, db: AsyncSession = Depends(get_db)
) -> PipelineRunRead:
    repo = PipelineRepository(db)
    run = await repo.get_run(run_id)
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline run not found")
    return _run_to_read(run, await _is_stalled(run))


@router.get("/pipeline/{run_id}/stream")
async def stream_pipeline(run_id: uuid.UUID) -> EventSourceResponse:
    return EventSourceResponse(redis_sse_stream(run_progress_channel(str(run_id))))


@router.post(
    "/corpora/{corpus_id}/project",
    status_code=status.HTTP_202_ACCEPTED,
)
async def trigger_projection(corpus_id: uuid.UUID) -> dict[str, str]:
    run_id = str(uuid.uuid4())
    get_celery_app().send_task(
        "groundwork_worker.tasks.project.project_corpus",
        args=[run_id, str(corpus_id)],
    )
    return {"run_id": run_id, "status": "dispatched"}
