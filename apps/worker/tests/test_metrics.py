import asyncio

from groundwork_shared.llm.answers import record_answer
from groundwork_worker.metrics import RunMetrics, _nest, format_report


def test_counts_accumulate_before_a_flush():
    metrics = RunMetrics(None)
    metrics.count("segments.total", 3)
    metrics.count("segments.total")

    assert metrics._pending["segments.total"] == 4


def test_zero_amounts_are_not_recorded():
    metrics = RunMetrics(None)
    metrics.count("segments.total", 0)

    assert "segments.total" not in metrics._pending


def test_flush_without_a_run_clears_pending_counts():
    metrics = RunMetrics(None)
    metrics.count("segments.total", 5)
    asyncio.run(metrics.flush())

    assert not metrics._pending


def test_timing_records_elapsed_milliseconds():
    metrics = RunMetrics(None)

    async def run() -> None:
        async with metrics.time("stage_ms.parse"):
            await asyncio.sleep(0.01)

    asyncio.run(run())
    assert metrics._pending["stage_ms.parse"] >= 1


def test_timing_records_even_when_the_stage_raises():
    metrics = RunMetrics(None)

    async def run() -> None:
        async with metrics.time("stage_ms.parse"):
            raise ValueError("boom")

    try:
        asyncio.run(run())
    except ValueError:
        pass

    assert "stage_ms.parse" in metrics._pending


def test_dotted_keys_nest_into_groups():
    assert _nest({"segments.total": 4, "segments.tables": 1, "arguments.total": 9}) == {
        "segments": {"tables": 1, "total": 4},
        "arguments": {"total": 9},
    }


def test_undotted_keys_stay_flat():
    assert _nest({"documents": 3}) == {"documents": 3}


def test_report_renders_groups_and_scalars():
    report = format_report({"segments": {"total": 4}, "documents": 3})

    assert "segments" in report
    assert "total 4" in report
    assert "documents" in report


async def test_a_stage_counts_answers_per_model() -> None:
    metrics = RunMetrics(None)
    async with metrics.stage("extract"):
        record_answer("llama3.1:8b")
        record_answer("llama3.1:8b")
    assert metrics._pending["models.llama3.1:8b"] == 2
    assert "stage_ms.extract" in metrics._pending
    assert _nest({"models.llama3.1:8b": 2}) == {"models": {"llama3.1:8b": 2}}
