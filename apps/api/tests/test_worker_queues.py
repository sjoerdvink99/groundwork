import pytest
from groundwork.infrastructure import celery as celery_infra
from groundwork_shared.enums import TaskQueue

_REQUIRED = {str(queue) for queue in TaskQueue}


class _Inspector:
    def __init__(self, result: object) -> None:
        self._result = result

    def active_queues(self) -> object:
        if isinstance(self._result, Exception):
            raise self._result
        return self._result


def _patch_inspect(monkeypatch: pytest.MonkeyPatch, result: object) -> None:
    class _Control:
        def inspect(self, timeout: float) -> _Inspector:
            return _Inspector(result)

    class _App:
        control = _Control()

    monkeypatch.setattr(celery_infra, "get_celery_app", lambda: _App())


def test_no_workers_reports_every_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_inspect(monkeypatch, None)
    assert celery_infra.uncovered_queues() == _REQUIRED


def test_worker_on_celerys_builtin_queue_only_reports_every_queue(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _patch_inspect(monkeypatch, {"worker@host": [{"name": "celery"}]})
    assert celery_infra.uncovered_queues() == _REQUIRED


def test_partial_coverage_reports_the_missing_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_inspect(monkeypatch, {"worker@host": [{"name": str(TaskQueue.DEFAULT)}]})
    assert celery_infra.uncovered_queues() == {str(TaskQueue.LLM)}


def test_full_coverage_reports_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_inspect(monkeypatch, {"worker@host": [{"name": name} for name in _REQUIRED]})
    assert celery_infra.uncovered_queues() == set()


def test_coverage_spread_across_workers_reports_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_inspect(
        monkeypatch,
        {
            "worker@a": [{"name": str(TaskQueue.DEFAULT)}],
            "worker@b": [{"name": str(TaskQueue.LLM)}],
        },
    )
    assert celery_infra.uncovered_queues() == set()


def test_unreachable_broker_fails_open(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_inspect(monkeypatch, OSError("broker unreachable"))
    assert celery_infra.uncovered_queues() == set()


def test_a_task_sent_by_the_api_lands_on_a_queue_the_worker_reads(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(celery_infra, "_celery_app", None)
    app = celery_infra.get_celery_app()
    route = app.amqp.router.route({}, "groundwork_worker.tasks.orchestrate.run_pipeline")
    assert route["queue"].name in _REQUIRED
