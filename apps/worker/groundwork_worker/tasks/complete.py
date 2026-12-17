import asyncio
import uuid
from datetime import UTC, datetime

from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import PipelineRunModel

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.metrics import collect
from groundwork_worker.progress import publish_event


@celery_app.task(name="groundwork_worker.tasks.complete.complete_run", bind=True)
def complete_run(self, run_id: str, corpus_id: str) -> dict:
    asyncio.run(mark_complete(run_id))
    return {"corpus_id": corpus_id}


async def mark_complete(run_id: str) -> None:
    metrics = await collect(run_id)
    async with get_session() as session:
        run = await session.get(PipelineRunModel, uuid.UUID(run_id))
        if run:
            run.stage = str(PipelineStage.COMPLETED)
            run.progress = 1.0
            run.metrics = merge_metrics(run.metrics or {}, metrics)
            run.error_message = None
            run.completed_at = datetime.now(UTC)
            await session.commit()

    publish_event(
        run_id,
        {"event": "pipeline_done", "stage": str(PipelineStage.COMPLETED), "progress": 1.0},
    )


def merge_metrics(earlier: dict[str, object], latest: dict[str, object]) -> dict[str, object]:
    merged = {**earlier, **latest}
    for group, values in latest.items():
        before = earlier.get(group)
        if isinstance(before, dict) and isinstance(values, dict):
            merged[group] = {**before, **values}
    return merged
