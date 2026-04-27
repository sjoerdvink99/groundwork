# Deployment

Self-contained production stack: `docker-compose.prod.yml`. Postgres, Redis, Qdrant and MinIO run
alongside the API, the Celery worker, and an nginx container that serves the built frontend and
proxies `/api` to the API. Only the web port is published; every backing store stays on the
internal compose network.

The database starts empty. Migrations run automatically on API start; nothing is seeded.

## Files

| File                             | Purpose                                                   |
| -------------------------------- | --------------------------------------------------------- |
| `docker-compose.prod.yml`        | The production stack                                       |
| `dockerfiles/api.Dockerfile`     | API image (uv, lockfile-pinned, non-root)                  |
| `dockerfiles/worker.Dockerfile`  | Celery worker image                                        |
| `dockerfiles/web.Dockerfile`     | Vite build → nginx                                         |
| `nginx/default.conf`             | SPA routing + `/api` reverse proxy (SSE-safe)              |
| `.env.example`                   | Template for `deployment/.env`                             |

`docker-compose.infra.yml` is the local development stack (`make infra`) and is not used for
deployment.

## Deploy

```bash
cp deployment/.env.example deployment/.env
# set POSTGRES_PASSWORD and MINIO_ROOT_PASSWORD — both are required, the stack refuses to start without them

make deploy-build
make deploy-up
```

The workbench is then at `http://<host>:${WEB_PORT}` (default `8080`).

```bash
make deploy-ps       # service status
make deploy-logs     # follow logs
make deploy-config   # rendered compose, for checking interpolation
make deploy-down     # stop (volumes survive)
```

Compose reads `deployment/.env` automatically because it sits next to the compose file. It is
gitignored.

## Configuration

Everything is driven by `deployment/.env`.

- `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `WORKER_INTERNAL_SECRET` — **required**, no defaults.
- `WEB_PORT` — host port for the workbench.
- `WORKER_CONCURRENCY` — Celery worker processes.
- `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_EMBEDDING_MODEL` /
  `QDRANT_EMBEDDING_DIM` — the LLM backend. The default points at Ollama on the host via
  `host.docker.internal`, which is mapped to the host gateway for Linux hosts too. For OpenAI, set
  `OPENAI_BASE_URL=` (empty), a real key, and `QDRANT_EMBEDDING_DIM=1536` for
  `text-embedding-3-*`.
- `AGENT_MODEL` / `AGENT_WORKER_MODEL` — default to `OPENAI_MODEL`, so switching provider does not
  silently leave the agent on Llama.
- `OPENAI_OVERRIDE_BASE_URL` / `OPENAI_OVERRIDE_MODEL` / `LLM_SESSION_TTL_SECONDS` /
  `WORKER_INTERNAL_SECRET` — runtime provider selection (below).

CORS is not configured because the frontend and API are same-origin behind nginx.

### Runtime provider selection

Analysts pick the model from the workbench without touching `.env`. Two independent slots:
**extraction** (Sources panel header) drives the ingestion pipeline, **workbench** (canvas controls)
drives agent operations — so local extraction with an OpenAI workbench is a supported combination.
Each slot is either `local` (endpoint + model name) or `openai` (API key, model
`OPENAI_OVERRIDE_MODEL`).

A key is submitted once and held **in API process memory only** — never written to disk, never in
Redis, never returned to the browser. The API hands back an opaque session id in an httpOnly,
`SameSite=Strict` cookie, so the SPA can never read the key back. It is forgotten on reset, after
`LLM_SESSION_TTL_SECONDS` idle (sliding, default 3600), when the browser tab closes, and on every
API restart or redeploy.

Slots apply to **chat completions only**. Embeddings and search always keep using
`OPENAI_BASE_URL` / `OPENAI_EMBEDDING_MODEL`, because the corpus vectors in Qdrant are fixed at
`QDRANT_EMBEDDING_DIM` and a mid-flight embedding swap would make them incompatible.

**The worker never receives the key.** Celery task args land in Redis, which persists to disk, so
`trigger_pipeline` passes only the opaque session id; the worker redeems it over the internal
network at `/api/v1/internal/llm-credentials/{slot}`, presenting `WORKER_INTERNAL_SECRET`. That
route is `include_in_schema=False`, returns a bare 404 for a wrong **or unset** secret (so a
misconfigured deployment fails closed), and nginx hard-denies `/api/v1/internal/` so it is
unreachable from outside the compose network. Set `WORKER_INTERNAL_SECRET` in `deployment/.env` —
it is required and has no default. Generate one with `openssl rand -hex 32`.

The cookie is marked `Secure` only when the request arrives over HTTPS, so it works on a plain-HTTP
`WEB_PORT` deployment and hardens automatically behind a TLS terminator. The session lives in one
process, so do not run the API with `uvicorn --workers > 1` without moving the store elsewhere.

### Extraction cost estimates

The Sources panel shows an approximate cost range for extracting the uploaded documents on the
selected extraction model. It is computed from `documents.char_count` (captured at upload) against
the pipeline's per-stage call profile; list prices live in `PRICES` in
`apps/api/groundwork/services/estimate.py` and **must be updated when the provider changes them**.
An unlisted model reports token counts with no cost, and a local slot reports no API cost.

## Loading a corpus

Extraction is GPU-bound and runs elsewhere; a deployment receives `corpora/graphs.dump` and rebuilds
the derived stores. Run against the deployed Postgres:

```bash
docker compose -f deployment/docker-compose.prod.yml exec -T postgres psql -U groundwork -d postgres \
  -c 'drop database if exists groundwork with (force)' \
  -c 'create database groundwork owner groundwork'
docker compose -f deployment/docker-compose.prod.yml exec -T postgres \
  pg_restore -U groundwork -d groundwork --no-owner < corpora/graphs.dump
```

Then rebuild Qdrant vectors and MinIO objects with `scripts/backfill_component_vectors.py` and
`scripts/restore_document_storage.py`, pointed at the deployed services. See `corpora/README.md`.

## Behind a public domain

Put a TLS terminator (Caddy, Traefik, or an nginx on the host) in front of the `web` container and
forward to `${WEB_PORT}`. Keep `proxy_buffering off` on any additional proxy layer — the agent
narration and pipeline progress are SSE streams and will otherwise arrive only at completion.
