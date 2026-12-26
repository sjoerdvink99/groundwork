from celery import Celery
from groundwork_shared.enums import TaskQueue

from groundwork.config import settings

_celery_app: Celery | None = None

INSPECT_TIMEOUT_SECONDS = 1.5


def get_celery_app() -> Celery:
    global _celery_app
    if _celery_app is None:
        _celery_app = Celery(
            "groundwork_worker",
            broker=settings.celery_broker_url,
            backend=settings.celery_result_backend,
        )
        _celery_app.conf.task_default_queue = str(TaskQueue.DEFAULT)
    return _celery_app


def uncovered_queues() -> set[str]:
    required = {str(queue) for queue in TaskQueue}
    try:
        active = get_celery_app().control.inspect(timeout=INSPECT_TIMEOUT_SECONDS).active_queues()
    except Exception:
        return set()
    if active is None:
        return required
    consumed = {queue["name"] for queues in active.values() for queue in queues}
    return required - consumed
