FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml uv.lock ./
COPY packages/shared/pyproject.toml packages/shared/
COPY apps/api/pyproject.toml apps/api/
COPY apps/worker/pyproject.toml apps/worker/

RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-workspace --package groundwork-worker

COPY packages/shared/ packages/shared/
COPY apps/worker/ apps/worker/

RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package groundwork-worker

RUN /app/.venv/bin/python -c "\
from pathlib import Path; \
from docling.utils.model_downloader import download_models; \
download_models(Path('/app/docling-models'), with_layout=True, with_tableformer=True, \
                with_code_formula=False, with_picture_classifier=False, with_rapidocr=False)"


FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/app/.venv/bin:$PATH" \
    DOCLING_ARTIFACTS_PATH=/app/docling-models \
    HF_HUB_OFFLINE=1

RUN useradd --system --create-home --uid 10001 groundwork

WORKDIR /app

COPY --from=builder --chown=groundwork:groundwork /app/.venv /app/.venv
COPY --from=builder --chown=groundwork:groundwork /app/packages/shared /app/packages/shared
COPY --from=builder --chown=groundwork:groundwork /app/apps/worker /app/apps/worker
COPY --from=builder --chown=groundwork:groundwork /app/docling-models /app/docling-models

USER groundwork
WORKDIR /app/apps/worker

HEALTHCHECK --interval=60s --timeout=20s --start-period=60s --retries=3 \
    CMD celery -A groundwork_worker.app inspect ping -d "celery@$HOSTNAME"

CMD ["celery", "-A", "groundwork_worker.app", "worker", "--loglevel=info", "-Q", "default,llm"]
