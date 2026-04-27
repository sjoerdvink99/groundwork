import asyncio
import json
import logging
import os
import uuid
from datetime import UTC, datetime

import redis.asyncio as aioredis
from groundwork_shared.models import PipelineRunModel
from sqlalchemy import select

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.metrics import collect

logger = logging.getLogger(__name__)

_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6380/0")


@celery_app.task(name="groundwork_worker.tasks.complete.complete_run", bind=True)
def complete_run(self, run_id: str, corpus_id: str) -> dict:
    asyncio.run(mark_complete(run_id))
    return {"corpus_id": corpus_id}


async def mark_complete(run_id: str) -> None:
    metrics = await collect(run_id)
    async with get_session() as session:
        result = await session.execute(
            select(PipelineRunModel).where(PipelineRunModel.id == uuid.UUID(run_id))
        )
        run = result.scalar_one_or_none()
        if run:
            run.stage = "completed"
            run.progress = 1.0
            run.metrics = metrics
            run.completed_at = datetime.now(UTC)
            await session.commit()

    try:
        r = aioredis.Redis.from_url(_BROKER_URL, decode_responses=True)
        await r.publish(
            f"pipeline:{run_id}:progress",
            json.dumps({"event": "pipeline_done", "stage": "completed", "progress": 1.0}),
        )
        await r.aclose()
    except aioredis.RedisError as exc:
        logger.debug("pipeline_done_publish_skipped: %s", exc)
