import json
import logging
import os
import time
import uuid

import redis
from groundwork_shared.channels import (
    RUN_HEARTBEAT_TTL_SECONDS,
    run_heartbeat_key,
    run_progress_channel,
)
from groundwork_shared.enums import PipelineStage
from groundwork_shared.models import PipelineRunModel
from sqlalchemy import select

from groundwork_worker._db import get_session

logger = logging.getLogger(__name__)

_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6380/0")
_client: redis.Redis | None = None

_ADVANCE_MIN_INTERVAL = 0.25

DOCUMENT_PHASE_WEIGHT = 0.6


def _get_client() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(_BROKER_URL, decode_responses=True)
    return _client


def publish_event(run_id: str, payload: dict[str, object]) -> None:
    try:
        client = _get_client()
        client.publish(run_progress_channel(run_id), json.dumps(payload))
        client.set(run_heartbeat_key(run_id), "1", ex=RUN_HEARTBEAT_TTL_SECONDS)
    except redis.RedisError as exc:
        logger.debug("progress_publish_skipped: %s", exc)


def publish_run_progress(run_id: str, stage: PipelineStage, progress: float) -> None:
    publish_event(run_id, {"event": "run_stage", "stage": str(stage), "progress": progress})


def publish_run_failed(run_id: str, message: str) -> None:
    publish_event(run_id, {"event": "error", "stage": str(PipelineStage.FAILED), "detail": message})


async def mark_stage(run_id: str, stage: PipelineStage, progress: float | None = None) -> None:
    current = progress or 0.0
    async with get_session() as session:
        result = await session.execute(
            select(PipelineRunModel).where(PipelineRunModel.id == uuid.UUID(run_id))
        )
        run = result.scalar_one_or_none()
        if run and run.stage not in (PipelineStage.COMPLETED, PipelineStage.FAILED):
            run.stage = str(stage)
            if progress is not None:
                run.progress = max(run.progress or 0.0, progress)
            await session.commit()
            current = run.progress or 0.0
    publish_run_progress(run_id, stage, current)


class RedisReporter:
    def __init__(self, run_id: str, document_id: str | None = None) -> None:
        self._run_id = run_id
        self._document_id = document_id
        self._stage = ""
        self._total = 0
        self._done = 0
        self._started = 0.0
        self._last_publish = 0.0

    def start(self, stage: str, total: int) -> None:
        self._stage = stage
        self._total = total
        self._done = 0
        self._started = time.monotonic()
        self._last_publish = 0.0
        self._publish({"event": "stage_started", "total": total})

    def advance(self, detail: str) -> None:
        self._done += 1
        now = time.monotonic()
        if self._done < self._total and now - self._last_publish < _ADVANCE_MIN_INTERVAL:
            return
        self._last_publish = now
        self._publish({"event": "stage_advanced", "total": self._total, "detail": detail})

    def finish(self, summary: str) -> None:
        self._publish(
            {
                "event": "stage_finished",
                "total": self._total,
                "summary": summary,
                "elapsed_ms": round((time.monotonic() - self._started) * 1000),
            }
        )

    def _publish(self, payload: dict[str, object]) -> None:
        publish_event(
            self._run_id,
            {**payload, "stage": self._stage, "done": self._done, "document_id": self._document_id},
        )
