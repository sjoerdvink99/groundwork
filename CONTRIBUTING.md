# Contributing

Follow the quick start in the [README](README.md) first. Local models are the default, so you do not
need an API key.

## Before you open a pull request

```bash
make lint
make typecheck
make test
```

`make test-shared`, `make test-api`, `make test-worker`, and `make test-web` run one suite each.
`make format` fixes formatting. `make install-hooks` runs the checks before each commit.

1. Create a branch from `main`.
2. Keep the change small and add tests for new behavior.
3. Update the document in `docs/` that describes what you changed.
4. Explain what changed and why in the pull request.

## Code style

- Write no comments or docstrings. Use clear names and small functions.
- Type everything. TypeScript code has no `any`.
- Remove code that is no longer used.
- Use the design tokens in the web app. Do not write raw colors.

## Where code goes

| Backend folder | Holds |
| --- | --- |
| `routes/` | HTTP handling |
| `services/` | Application logic |
| `agents/` | Model operations and the checks on their output |
| `domain/` | Types |
| `repositories/` | Database and vector queries |
| `infrastructure/` | Connections |

Frontend code lives in `apps/web/src/features`, with one folder per feature. Shared state lives in
`apps/web/src/stores`.

## Common changes

**Add an agent operation.** Add it to `OperationType` in `packages/shared`, write its function in
`apps/api/groundwork/agents/operations`, and register it in that package's `__init__.py`. Then add
its payload type, its card, and its menu entry in the web app. See [docs/agent.md](docs/agent.md).

**Change the graph grammar.** Edit `packages/shared/groundwork_shared/grammar.py` and run
`make grammar`. Read [docs/formalism.md](docs/formalism.md) first. The set of node kinds and
operations is meant to stay closed.

## Report a problem

Open an issue on GitHub. Say what you did, what you expected, and what happened.
