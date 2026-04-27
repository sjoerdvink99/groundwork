from groundwork_shared.enums import TaskQueue
from groundwork_worker.app import celery_app
from groundwork_worker.tasks.extract import extract_arguments
from groundwork_worker.tasks.segment import segment_document

_SKIPPED = {"document_id": "gone", "skipped": True}


def test_declared_queues_cover_every_routed_queue() -> None:
    routed = {route["queue"] for route in celery_app.conf.task_routes.values()}
    declared = {queue.name for queue in celery_app.conf.task_queues}
    assert routed <= declared


def test_declared_queues_match_the_shared_enum() -> None:
    declared = {queue.name for queue in celery_app.conf.task_queues}
    assert declared == {str(queue) for queue in TaskQueue}


def test_default_queue_is_never_celerys_builtin() -> None:
    assert celery_app.conf.task_default_queue == str(TaskQueue.DEFAULT)
    assert "celery" not in {queue.name for queue in celery_app.conf.task_queues}


def test_segment_passes_a_skipped_document_through() -> None:
    assert segment_document.run(_SKIPPED, "run", "corpus", "gone") == _SKIPPED


def test_extract_passes_a_skipped_document_through() -> None:
    assert extract_arguments.run(_SKIPPED, "run", "corpus", "gone", None) == _SKIPPED
