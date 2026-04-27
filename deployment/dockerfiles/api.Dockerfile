FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

COPY pyproject.toml uv.lock ./
COPY packages/shared/pyproject.toml packages/shared/
COPY apps/api/pyproject.toml apps/api/
COPY apps/worker/pyproject.toml apps/worker/

RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-workspace --package groundwork-api

COPY packages/shared/ packages/shared/
COPY apps/api/ apps/api/

RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package groundwork-api


FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/app/.venv/bin:$PATH"

RUN useradd --system --create-home --uid 10001 groundwork

WORKDIR /app

COPY --from=builder --chown=groundwork:groundwork /app/.venv /app/.venv
COPY --from=builder --chown=groundwork:groundwork /app/packages/shared /app/packages/shared
COPY --from=builder --chown=groundwork:groundwork /app/apps/api /app/apps/api
COPY --chown=groundwork:groundwork deployment/dockerfiles/api-entrypoint.sh /app/entrypoint.sh

RUN chmod +x /app/entrypoint.sh

USER groundwork
WORKDIR /app/apps/api

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=6 \
    CMD python -c "import urllib.request as r; r.urlopen('http://127.0.0.1:8000/api/v1/health').read()"

ENTRYPOINT ["/app/entrypoint.sh"]
