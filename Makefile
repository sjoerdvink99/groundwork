.PHONY: infra infra-down infra-observability setup db-migrate \
        db-reset db-rollback db-generate dev dev-api dev-worker dev-web pipeline corpus-save corpus-load \
        corpus-measure corpus-list corpus-prune corpus-drop corpus-export \
        corpus-finish pipeline-batch lint format test test-shared test-api test-worker test-web typecheck build \
        clean install-hooks grammar deploy-build deploy-up deploy-down deploy-logs deploy-ps \
        deploy-config

COMPOSE := docker compose -f deployment/docker-compose.infra.yml
PG := $(COMPOSE) exec -T postgres
CID = $$($(COMPOSE) ps -q postgres)
STAGE := /tmp/groundwork-transfer.dump

# ─── Infrastructure ───────────────────────────────────────────────────────────

infra:
	docker compose -f deployment/docker-compose.infra.yml up -d --wait

infra-down:
	docker compose -f deployment/docker-compose.infra.yml down

infra-observability:
	docker compose -f deployment/docker-compose.infra.yml --profile observability up -d --wait

# ─── Setup ────────────────────────────────────────────────────────────────────

setup:
	uv sync --all-packages
	bun install

install-hooks:
	git config core.hooksPath .githooks

# ─── Database ─────────────────────────────────────────────────────────────────

require-env:
	@test -f .env || { \
		echo "No .env at the repository root. Copy the template first:"; \
		echo "  cp .env.example .env"; \
		exit 1; }

db-reset: require-env
	@echo "Dropping and recreating the 'groundwork' database — all corpora will be lost."
	$(PG) psql -U groundwork -d postgres \
		-c 'drop database if exists groundwork with (force)' \
		-c 'create database groundwork owner groundwork'
	$(MAKE) db-migrate
	@echo "Empty database at head. Qdrant and MinIO still hold the old vectors and files;"
	@echo "they are keyed by id, so a fresh extraction simply writes new ones."

db-migrate: require-env
	cd apps/api && uv run alembic upgrade head

db-rollback: require-env
	cd apps/api && uv run alembic downgrade -1

db-generate: require-env
	cd apps/api && uv run alembic revision --autogenerate -m "$(msg)"

# ─── Dev servers ──────────────────────────────────────────────────────────────

dev-api:
	cd apps/api && uv run uvicorn groundwork.main:app --reload --timeout-graceful-shutdown 2 --port 8000

dev-worker:
	cd apps/worker && uv run --env-file ../../.env celery -A groundwork_worker.app worker --loglevel=info -Q default,llm

dev-web:
	bun --filter @groundwork/web dev

dev:
	$(MAKE) -j3 dev-api dev-worker dev-web

pipeline:
	uv run --package groundwork-worker --env-file .env groundwork-pipeline $(ARGS)

MANIFEST ?= corpora.toml

corpus-finish: require-env
	uv run --package groundwork-worker --env-file .env python scripts/finish_corpus.py $(CORPUS)

pipeline-batch:
	uv run --package groundwork-worker --env-file .env python scripts/batch_pipeline.py $(MANIFEST) $(ARGS)

# ─── Corpora ──────────────────────────────────────────────────────────────────

DUMP := corpora/graphs.dump
CORPORA := uv run --package groundwork-worker --env-file .env python scripts/corpora.py

corpus-save: require-env
	@$(CORPORA) check
	@cid=$(CID); db=$$($(CORPORA) dbname); echo "dumping $$db"; \
	docker exec $$cid pg_dump "$$($(CORPORA) dsn)" -Fc -f $(STAGE) && \
	if ! docker exec $$cid pg_restore -l $(STAGE) | grep -q "TABLE DATA"; then \
		echo "dump came out empty — check DATABASE_URL and that migrations have run"; \
		docker exec $$cid rm -f $(STAGE); exit 1; \
	fi && \
	docker cp $$cid:$(STAGE) $(DUMP) && docker exec $$cid rm -f $(STAGE)
	@ls -lh $(DUMP)

corpus-export: require-env
	@test -n "$(CORPUS)" || { echo "Usage: make corpus-export CORPUS='<name>'"; exit 1; }
	@$(CORPORA) check
	@cid=$(CID); db=$$($(CORPORA) dbname); tmp=$${db}_export; \
	echo "staging $$db into $$tmp"; \
	docker exec $$cid pg_dump "$$($(CORPORA) dsn)" -Fc -f $(STAGE) && \
	docker exec $$cid psql "$$($(CORPORA) dsn --database postgres)" -q \
		-c "drop database if exists $$tmp with (force)" \
		-c "create database $$tmp owner groundwork" && \
	docker exec $$cid pg_restore -d "$$($(CORPORA) dsn --database $${db}_export)" --no-owner $(STAGE) && \
	docker exec $$cid psql "$$($(CORPORA) dsn --database $$tmp)" -q -v ON_ERROR_STOP=1 \
		-c "delete from corpora where name <> '$(CORPUS)'" && \
	kept=$$(docker exec $$cid psql "$$($(CORPORA) dsn --database $$tmp)" -tAc "select count(*) from corpora" 2>/dev/null | tr -d '[:space:]'); \
	if [ -z "$$kept" ] || [ "$$kept" = "0" ]; then \
		echo "No corpus named '$(CORPUS)' — nothing exported"; \
		docker exec $$cid psql "$$($(CORPORA) dsn --database postgres)" -q -c "drop database if exists $$tmp with (force)"; \
		docker exec $$cid rm -f $(STAGE); exit 1; \
	fi && \
	docker exec $$cid pg_dump "$$($(CORPORA) dsn --database $$tmp)" -Fc -f $(STAGE) && \
	docker cp $$cid:$(STAGE) $(DUMP) && \
	docker exec $$cid rm -f $(STAGE) && \
	docker exec $$cid psql "$$($(CORPORA) dsn --database postgres)" -q -c "drop database if exists $$tmp with (force)"
	@$(PG) pg_restore -l < $(DUMP) | grep -q "TABLE DATA" \
		|| { echo "$(DUMP) came out empty — removing it"; rm -f $(DUMP); exit 1; }
	@ls -lh $(DUMP)

corpus-load: require-env
	@test -f $(DUMP) || { echo "$(DUMP) not found — extract on the GPU box, then 'make corpus-save'"; exit 1; }
	@cid=$(CID); db=$$($(CORPORA) dbname); \
	docker cp $(DUMP) $$cid:$(STAGE) && \
	if ! docker exec $$cid pg_restore -l $(STAGE) | grep -q "TABLE DATA"; then \
		echo "$(DUMP) contains no data — refusing to replace the database"; \
		docker exec $$cid rm -f $(STAGE); exit 1; \
	fi && \
	echo "restoring into $$db" && \
	docker exec $$cid psql "$$($(CORPORA) dsn --database postgres)" -q \
		-c "drop database if exists $$db with (force)" \
		-c "create database $$db owner groundwork" && \
	docker exec $$cid pg_restore -d "$$($(CORPORA) dsn)" --no-owner $(STAGE) && \
	docker exec $$cid rm -f $(STAGE)
	cd apps/worker && uv run --env-file ../../.env python ../../scripts/backfill_component_vectors.py
	cd apps/worker && uv run --env-file ../../.env python ../../scripts/restore_document_storage.py
	$(MAKE) corpus-measure
	@$(CORPORA) list

corpus-list: require-env
	@$(CORPORA) list

corpus-prune: require-env
	@$(CORPORA) prune

corpus-drop: require-env
	@test -n "$(CORPUS)" || { echo "Usage: make corpus-drop CORPUS='<name>'"; exit 1; }
	@$(CORPORA) drop "$(CORPUS)"

corpus-measure:
	cd apps/worker && uv run --env-file ../../.env python ../../scripts/backfill_document_char_counts.py

# ─── Deployment ───────────────────────────────────────────────────────────────

DEPLOY := docker compose -f deployment/docker-compose.prod.yml

deploy-build:
	$(DEPLOY) build

deploy-up:
	$(DEPLOY) up -d --wait

deploy-down:
	$(DEPLOY) down

deploy-logs:
	$(DEPLOY) logs -f --tail=100

deploy-ps:
	$(DEPLOY) ps

deploy-config:
	$(DEPLOY) config

# ─── Code quality ─────────────────────────────────────────────────────────────

grammar:
	uv run python scripts/gen_grammar_ts.py

lint:
	uv run python scripts/gen_grammar_ts.py --check
	uv run ruff check apps/ packages/ scripts/
	uv run ruff format --check apps/ packages/ scripts/
	bun --filter @groundwork/web lint
	bun --filter @groundwork/web format:check

format:
	uv run ruff format apps/ packages/ scripts/
	uv run ruff check --fix apps/ packages/ scripts/
	bun --filter @groundwork/web format

typecheck:
	cd apps/api && uv run pyright .
	cd apps/worker && uv run pyright .
	cd packages/shared && uv run --package groundwork-worker pyright .
	cd apps/web && bunx tsc --noEmit

build:
	cd apps/web && bun run build

# ─── Tests ────────────────────────────────────────────────────────────────────

test:
	$(MAKE) test-shared test-api test-worker test-web

test-shared:
	cd packages/shared && uv run pytest -v

test-api:
	cd apps/api && uv run pytest -v

test-worker:
	cd apps/worker && uv run pytest -v

test-web:
	bun --filter @groundwork/web test

# ─── Clean ────────────────────────────────────────────────────────────────────

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .pytest_cache -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name dist -exec rm -rf {} + 2>/dev/null || true
	find . -name "*.pyc" -delete 2>/dev/null || true
	find . -name ".DS_Store" -delete 2>/dev/null || true
	find . -name "*.tsbuildinfo" -delete 2>/dev/null || true
