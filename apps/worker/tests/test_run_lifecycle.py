import asyncio
from datetime import date
from types import SimpleNamespace

import pytest
from groundwork_worker.dates import year_end, year_start
from groundwork_worker.llm import gather_bounded
from groundwork_worker.tasks import orchestrate
from groundwork_worker.tasks.complete import merge_metrics


def test_a_failed_task_marks_the_run_failed(monkeypatch: pytest.MonkeyPatch) -> None:
    failures: list[tuple[str, str]] = []

    async def record(run_id: str, message: str) -> None:
        failures.append((run_id, message))

    monkeypatch.setattr(orchestrate, "_mark_failed", record)
    monkeypatch.setattr(orchestrate, "publish_run_failed", lambda *_: None)

    request = SimpleNamespace(task="groundwork_worker.tasks.extract.extract_arguments")
    errback = orchestrate.fail_pipeline.s("run-1")
    errback(request, ValueError("bad year"), None)

    assert failures == [("run-1", "extract_arguments failed: ValueError")]


def test_years_outside_the_calendar_are_ignored() -> None:
    assert year_start(2021) == date(2021, 1, 1)
    assert year_end(2021) == date(2021, 12, 31)
    for year in (None, 0, -5, 20245):
        assert year_start(year) is None
        assert year_end(year) is None


def test_finishing_again_keeps_the_extraction_metrics() -> None:
    earlier: dict[str, object] = {
        "arguments": {"total": 40},
        "stage_ms": {"parse": 10, "cluster": 5},
    }
    latest: dict[str, object] = {"stage_ms": {"cluster": 7}}
    assert merge_metrics(earlier, latest) == {
        "arguments": {"total": 40},
        "stage_ms": {"parse": 10, "cluster": 7},
    }


async def test_bounded_gather_keeps_input_order() -> None:
    async def slow_first(item: int) -> int:
        await asyncio.sleep(0.01 * (3 - item))
        return item * 10

    assert await gather_bounded([1, 2, 3], 3, slow_first) == [10, 20, 30]
