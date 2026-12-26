import logging
import uuid
from collections import Counter
from contextlib import asynccontextmanager
from time import monotonic

from groundwork_shared.llm import count_answers
from groundwork_shared.models import RunMetricModel
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from groundwork_worker._db import get_session

logger = logging.getLogger(__name__)


class RunMetrics:
    def __init__(self, run_id: str | None) -> None:
        self._run_id = run_id
        self._pending: Counter[str] = Counter()

    def count(self, key: str, amount: int = 1) -> None:
        if amount:
            self._pending[key] += amount

    @asynccontextmanager
    async def time(self, key: str):
        started = monotonic()
        try:
            yield
        finally:
            self._pending[key] += round((monotonic() - started) * 1000)

    @asynccontextmanager
    async def stage(self, name: str):
        with count_answers() as answers:
            try:
                async with self.time(f"stage_ms.{name}"):
                    yield
            finally:
                for model, count in answers.items():
                    self.count(f"models.{model}", count)

    async def flush(self) -> None:
        if not self._run_id or not self._pending:
            self._pending.clear()
            return
        rows = [
            {"run_id": uuid.UUID(self._run_id), "key": key, "value": value}
            for key, value in self._pending.items()
        ]
        self._pending.clear()
        statement = insert(RunMetricModel).values(rows)
        statement = statement.on_conflict_do_update(
            index_elements=["run_id", "key"],
            set_={"value": RunMetricModel.value + statement.excluded.value},
        )
        try:
            async with get_session() as session:
                await session.execute(statement)
                await session.commit()
        except Exception:
            logger.warning("run_metrics_flush_failed", exc_info=True)


async def collect(run_id: str) -> dict[str, object]:
    async with get_session() as session:
        result = await session.execute(
            select(RunMetricModel.key, RunMetricModel.value).where(
                RunMetricModel.run_id == uuid.UUID(run_id)
            )
        )
        rows = result.all()
        await session.execute(
            delete(RunMetricModel).where(RunMetricModel.run_id == uuid.UUID(run_id))
        )
        await session.commit()
    return _nest(dict(rows))


def _nest(flat: dict[str, int]) -> dict[str, object]:
    nested: dict[str, object] = {}
    for key, value in sorted(flat.items()):
        group, _, leaf = key.partition(".")
        if not leaf:
            nested[group] = value
            continue
        bucket = nested.setdefault(group, {})
        if isinstance(bucket, dict):
            bucket[leaf] = value
    return nested


def format_report(metrics: dict[str, object]) -> str:
    lines: list[str] = []
    for group, value in metrics.items():
        if isinstance(value, dict):
            body = "  ".join(f"{k} {v}" for k, v in value.items())
            lines.append(f"  {group:<12} {body}")
        else:
            lines.append(f"  {group:<12} {value}")
    return "\n".join(lines)
