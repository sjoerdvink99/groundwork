import asyncio
import logging
import uuid
from datetime import date

from groundwork_shared.enums import PipelineStage, RelationType
from groundwork_shared.models import ArgumentModel, CrossDocRelationModel
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.progress import RedisReporter, mark_stage

logger = logging.getLogger(__name__)


@celery_app.task(name="groundwork_worker.tasks.resolve_temporal.resolve_temporal", bind=True)
def resolve_temporal(self, run_id: str, corpus_id: str) -> dict:
    reporter = RedisReporter(run_id)
    reporter.start("temporal", 1)
    asyncio.run(_resolve_and_mark(run_id, corpus_id))
    reporter.finish("done")
    return {"corpus_id": corpus_id}


async def _resolve_and_mark(run_id: str, corpus_id: str) -> None:
    await mark_stage(run_id, PipelineStage.RESOLVING_TEMPORAL, 0.88)
    await resolve_corpus(corpus_id)


async def resolve_corpus(corpus_id: str) -> None:
    async with get_session() as session:
        relations_result = await session.execute(
            select(CrossDocRelationModel)
            .join(
                ArgumentModel,
                ArgumentModel.id == CrossDocRelationModel.source_argument_id,
            )
            .where(ArgumentModel.corpus_id == uuid.UUID(corpus_id))
            .where(
                CrossDocRelationModel.relation_type.in_(
                    [RelationType.ATTACK, RelationType.REFINEMENT]
                )
            )
        )
        relations = relations_result.scalars().all()

        for relation in relations:
            source_arg_result = await session.execute(
                select(ArgumentModel)
                .options(joinedload(ArgumentModel.document))
                .where(ArgumentModel.id == relation.source_argument_id)
            )
            source_arg = source_arg_result.unique().scalar_one_or_none()

            target_arg_result = await session.execute(
                select(ArgumentModel)
                .options(
                    joinedload(ArgumentModel.document),
                    joinedload(ArgumentModel.warrants),
                )
                .where(ArgumentModel.id == relation.target_argument_id)
            )
            target_arg = target_arg_result.unique().scalar_one_or_none()

            if not source_arg or not target_arg:
                continue

            source_doc = source_arg.document
            target_doc = target_arg.document

            if not source_doc or not target_doc:
                continue

            source_year = source_doc.year
            target_year = target_doc.year

            if source_year is None or target_year is None:
                continue

            if source_year <= target_year:
                continue

            defeat_date = (
                source_doc.publication_date
                if source_doc.publication_date
                else date(source_year, 7, 2)
            )

            for warrant in target_arg.warrants:
                if warrant.valid_until is None or warrant.valid_until > defeat_date:
                    warrant.valid_until = defeat_date
                    logger.info(
                        "temporal_defeat argument=%s warrant=%s by_source_year=%s",
                        target_arg.id,
                        warrant.id,
                        source_year,
                    )

        await session.commit()
