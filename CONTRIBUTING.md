# Contributing to Groundwork

## Development setup

```bash
# 1. Copy env and add your OpenAI key
cp .env.example .env

# 2. Start infrastructure
make infra

# 3. Install all dependencies
make setup

# 4. Run database migrations
make db-migrate

# 5. Start development servers
make dev
```

## Code conventions

**Python**
- No comments or docstrings — names and structure must be self-documenting
- Strict type annotations on all functions and variables
- Ruff for formatting and linting (`make format`, `make lint`)
- Line length: 100 characters

**TypeScript**
- No `any` types
- No comments unless the logic is genuinely non-obvious
- ESLint + Prettier enforced (`bun --filter '@groundwork/web' lint`)
- Prefer `async/await` over promise chains

## Architecture layer rules

| Layer | Responsibility |
|---|---|
| `routes/` | HTTP only — parse request, call service, return response |
| `services/` | Business logic — orchestrate repos, no DB/HTTP knowledge |
| `domain/` | Core types — Pydantic models, enums, Protocol ABCs |
| `repositories/` | Data access only — SQLAlchemy + Qdrant queries |
| `infrastructure/` | Connection lifecycle only |

Do not import upward through the layers (e.g. no service importing from routes).

## PR process

1. Branch off `main`: `git checkout -b feat/your-feature`
2. Make changes, run `make lint` and `make test` locally
3. Open a PR with a clear summary of what changed and why
4. All CI checks must pass before merge

## Running tests

```bash
make test           # all tests
make test-shared    # shared package only
make test-api       # API only
make test-worker    # worker only
make test-web       # frontend only
```

## Reporting issues

Use the GitHub issue templates:
- **Bug report** — for unexpected behavior
- **Feature request** — for new functionality or improvements
