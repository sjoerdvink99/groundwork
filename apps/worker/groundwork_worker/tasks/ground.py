import asyncio
import logging
import uuid

from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import ArgumentModel, DocumentBlockModel, GroundsModel
from groundwork_shared.schemas import GroundingCheckResult
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.config import PipelineConfig
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.llm import (
    LlmBackend,
    extraction_config,
    gather_bounded,
    get_llm_backend,
    structured_completion,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.grounding import build_grounding_prompt
from groundwork_worker.reporting import SilentReporter, StageReporter

logger = logging.getLogger(__name__)


@celery_app.task(
    name="groundwork_worker.tasks.ground.ground_check",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def ground_check(
    self,
    verify_result: dict,
    run_id: str,
    corpus_id: str,
    document_id: str,
    session_id: str | None = None,
) -> dict:
    argument_ids = verify_result.get("argument_ids", [])
    asyncio.run(_ground_and_mark(run_id, corpus_id, document_id, argument_ids, session_id))
    return {"document_id": document_id, "argument_ids": argument_ids}


async def _ground_and_mark(
    run_id: str,
    corpus_id: str,
    document_id: str,
    argument_ids: list[str],
    session_id: str | None,
) -> None:
    await mark_stage(run_id, PipelineStage.GROUNDING)
    metrics = RunMetrics(run_id)
    async with metrics.time("stage_ms.ground"):
        await ground_document(
            argument_ids,
            corpus_id=corpus_id,
            reporter=RedisReporter(run_id, document_id),
            session_id=session_id,
            metrics=metrics,
        )
    await metrics.flush()


async def _load_windows(
    document_ids: set[uuid.UUID], radius: int
) -> dict[uuid.UUID, tuple[list[uuid.UUID], list[str]]]:
    windows: dict[uuid.UUID, tuple[list[uuid.UUID], list[str]]] = {}
    async with get_session() as session:
        for document_id in document_ids:
            result = await session.execute(
                select(DocumentBlockModel)
                .where(DocumentBlockModel.document_id == document_id)
                .order_by(DocumentBlockModel.ordinal)
            )
            blocks = list(result.scalars().all())
            windows[document_id] = (
                [block.id for block in blocks],
                [block.text for block in blocks],
            )
    return windows


def _context_for(
    block_id: uuid.UUID | None,
    fallback: str,
    window: tuple[list[uuid.UUID], list[str]] | None,
    radius: int,
) -> str:
    if block_id is None or window is None:
        return fallback
    ids, texts = window
    try:
        index = ids.index(block_id)
    except ValueError:
        return fallback
    start = max(0, index - radius)
    end = min(len(texts), index + radius + 1)
    return "\n\n".join(texts[start:end])


async def ground_document(
    argument_ids: list[str],
    corpus_id: str | None = None,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
    metrics: RunMetrics | None = None,
) -> None:
    backend = get_llm_backend(session_id)
    config = extraction_config(session_id)
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(None)

    uuids = [uuid.UUID(argument_id) for argument_id in argument_ids]
    if not uuids:
        return

    context: CorpusContext | None = None
    if corpus_id:
        async with get_session() as session:
            context = await load_corpus_context(session, corpus_id)

    async with get_session() as session:
        result = await session.execute(
            select(ArgumentModel)
            .options(selectinload(ArgumentModel.grounds), selectinload(ArgumentModel.segment))
            .where(ArgumentModel.id.in_(uuids))
        )
        arguments = list(result.scalars().all())
        windows = await _load_windows(
            {argument.document_id for argument in arguments}, config.ground_context_blocks
        )

        pending: list[tuple[GroundsModel, str]] = [
            (
                grounds,
                _context_for(
                    grounds.block_id,
                    argument.segment.text if argument.segment else grounds.text,
                    windows.get(argument.document_id),
                    config.ground_context_blocks,
                ),
            )
            for argument in arguments
            for grounds in argument.grounds
        ]

        progress.start("ground", len(pending))
        checks = await gather_bounded(
            pending,
            config.ground_concurrency,
            lambda item: _check_grounding(backend, config, item[0].text, item[1], context, counter),
            on_result=lambda item, _: progress.advance(item[0].text),
        )

        for (grounds, _), check in zip(pending, checks, strict=True):
            if check is None:
                continue
            grounds.is_grounded = check.is_grounded and check.quantitative_check_passed
            grounds.supporting_passages = check.supporting_passages
            counter.count("grounds.grounded" if grounds.is_grounded else "grounds.ungrounded", 1)

        await session.commit()
        progress.finish(f"{len(pending)} grounds checked")


async def _check_grounding(
    backend: LlmBackend,
    config: PipelineConfig,
    grounds_text: str,
    source_text: str,
    context: CorpusContext | None,
    metrics: RunMetrics,
) -> GroundingCheckResult | None:
    prompt = build_grounding_prompt(grounds_text, source_text, context)
    metrics.count("llm.ground_calls", 1)
    return await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        GroundingCheckResult,
    )
