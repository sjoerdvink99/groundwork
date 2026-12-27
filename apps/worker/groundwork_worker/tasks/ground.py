import asyncio
import uuid
from collections.abc import Sequence

from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import GroundsType, PipelineStage
from groundwork_shared.llm import RETRYABLE_MODEL_ERRORS, ChatModel
from groundwork_shared.models import ArgumentModel, DocumentBlockModel, GroundsModel
from groundwork_shared.schemas import GroundingCheckResult
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.config import get_config
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.extraction.figures import load_figures
from groundwork_worker.llm import (
    as_messages,
    extraction_model,
    gather_bounded,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.context import document_opening
from groundwork_worker.prompts.grounding import build_grounding_prompt
from groundwork_worker.reporting import SilentReporter, StageReporter


@celery_app.task(
    name="groundwork_worker.tasks.ground.ground_check",
    bind=True,
    autoretry_for=RETRYABLE_MODEL_ERRORS,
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
    async with metrics.stage("ground"):
        await ground_document(
            argument_ids,
            corpus_id=corpus_id,
            reporter=RedisReporter(run_id, document_id),
            session_id=session_id,
            metrics=metrics,
        )
    await metrics.flush()


async def _load_windows(
    document_ids: set[uuid.UUID],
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
    model = extraction_model(session_id)
    config = get_config()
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
        windows = await _load_windows({argument.document_id for argument in arguments})
        openings = {
            document_id: document_opening(texts) for document_id, (_, texts) in windows.items()
        }

        images = await _figure_images(arguments) if model.reads_images else {}

        pending: list[tuple[GroundsModel, str, str]] = [
            (
                grounds,
                _context_for(
                    grounds.block_id,
                    argument.passage or grounds.text,
                    windows.get(argument.document_id),
                    config.ground_context_blocks,
                ),
                openings[argument.document_id],
            )
            for argument in arguments
            for grounds in argument.grounds
        ]

        progress.start("ground", len(pending))
        checks = await gather_bounded(
            pending,
            config.ground_concurrency,
            lambda item: _check_grounding(
                model,
                item[0].text,
                item[1],
                context,
                counter,
                item[2],
                images.get(item[0].block_id) if item[0].block_id else None,
            ),
            on_result=lambda item, _: progress.advance(item[0].text),
        )

        for (grounds, _, _), check in zip(pending, checks, strict=True):
            if check is None:
                continue
            grounds.is_grounded = check.is_grounded and check.quantitative_check_passed
            grounds.supporting_passages = check.supporting_passages
            counter.count("grounds.grounded" if grounds.is_grounded else "grounds.ungrounded", 1)

        await session.commit()
        progress.finish(f"{len(pending)} grounds checked")


async def _figure_images(arguments: Sequence[ArgumentModel]) -> dict[uuid.UUID, bytes]:
    documents = {
        argument.document_id
        for argument in arguments
        if any(grounds.grounds_type == GroundsType.FIGURE for grounds in argument.grounds)
    }
    return {
        block_id: figure.image
        for document_id in documents
        for block_id, figure in (await load_figures(document_id)).items()
        if figure.image
    }


async def _check_grounding(
    model: ChatModel,
    grounds_text: str,
    source_text: str,
    context: CorpusContext | None,
    metrics: RunMetrics,
    opening: str,
    figure: bytes | None,
) -> GroundingCheckResult | None:
    prompt = build_grounding_prompt(grounds_text, source_text, context, opening, bool(figure))
    metrics.count("llm.ground_calls", 1)
    return await model.structured(
        as_messages(prompt, (figure,) if figure else ()), GroundingCheckResult
    )
