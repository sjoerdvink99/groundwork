import os

from celery import Celery
from groundwork_shared.enums import TaskQueue
from kombu import Queue

broker_url = os.getenv("CELERY_BROKER_URL", "redis://localhost:6380/0")
result_backend = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6380/1")

celery_app = Celery(
    "groundwork_worker",
    broker=broker_url,
    backend=result_backend,
    include=[
        "groundwork_worker.tasks.orchestrate",
        "groundwork_worker.tasks.parse",
        "groundwork_worker.tasks.segment",
        "groundwork_worker.tasks.extract",
        "groundwork_worker.tasks.verify",
        "groundwork_worker.tasks.ground",
        "groundwork_worker.tasks.embed",
        "groundwork_worker.tasks.corefer",
        "groundwork_worker.tasks.similarities",
        "groundwork_worker.tasks.cluster",
        "groundwork_worker.tasks.communities",
        "groundwork_worker.tasks.relate",
        "groundwork_worker.tasks.resolve_temporal",
        "groundwork_worker.tasks.project",
        "groundwork_worker.tasks.complete",
    ],
)

celery_app.conf.update(
    task_queues=tuple(Queue(queue) for queue in TaskQueue),
    task_default_queue=str(TaskQueue.DEFAULT),
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=3600,
    task_time_limit=3900,
    result_expires=86400,
    broker_transport_options={"visibility_timeout": 7200},
    task_routes={
        "groundwork_worker.tasks.orchestrate.*": {"queue": "default"},
        "groundwork_worker.tasks.parse.*": {"queue": "default"},
        "groundwork_worker.tasks.segment.*": {"queue": "default"},
        "groundwork_worker.tasks.extract.*": {"queue": "llm"},
        "groundwork_worker.tasks.verify.*": {"queue": "llm"},
        "groundwork_worker.tasks.ground.*": {"queue": "llm"},
        "groundwork_worker.tasks.embed.*": {"queue": "default"},
        "groundwork_worker.tasks.corefer.*": {"queue": "llm"},
        "groundwork_worker.tasks.similarities.*": {"queue": "default"},
        "groundwork_worker.tasks.cluster.*": {"queue": "default"},
        "groundwork_worker.tasks.communities.*": {"queue": "llm"},
        "groundwork_worker.tasks.relate.*": {"queue": "llm"},
        "groundwork_worker.tasks.resolve_temporal.*": {"queue": "default"},
        "groundwork_worker.tasks.project.*": {"queue": "default"},
        "groundwork_worker.tasks.complete.*": {"queue": "default"},
    },
)
