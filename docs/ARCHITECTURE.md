# Architecture

## Overview

```
Browser            React, TanStack Router and Query, Zustand, React Flow, Canvas
   |  HTTP and server-sent events
API                FastAPI, SQLAlchemy, Alembic
   |  Celery tasks through Redis
Worker             Document parsing and extraction
   |
Stores             PostgreSQL for the graph, Qdrant for vectors, MinIO for files
```

| Folder | Contents |
| --- | --- |
| `apps/web` | The interface |
| `apps/api` | The HTTP API and the agent |
| `apps/worker` | The extraction pipeline, which also runs from the command line |
| `packages/shared` | Database models, shared types, the graph grammar, and the model interface |

## Backend layers

| Layer | Responsibility |
| --- | --- |
| `routes/` | Read the request, call a service, return the response |
| `services/` | Application logic |
| `agents/` | Agent operations. See [agent.md](agent.md). |
| `domain/` | Types |
| `repositories/` | Database and vector queries |
| `infrastructure/` | Connections |

A layer never imports from `routes/`.

## The argument graph

Each document has arguments. Each argument has a claim and may have grounds, a warrant, backing, a
qualifier, and rebuttals. Relations between claims of different arguments are stored as well.

The graph lives in PostgreSQL tables. Most reads load whole arguments with their parts, which joins
do well. Qdrant holds one vector for each component and answers searches by meaning.

The allowed node and edge types are defined in `packages/shared/groundwork_shared/grammar.py`. The
web app uses a generated copy, so both sides follow the same rules. See [formalism.md](formalism.md).

## Extraction

For each document, the pipeline parses, segments, extracts, verifies, grounds, and embeds. It then
links and groups arguments across the corpus and computes the map positions. Documents are processed
in parallel. See [ingestion-pipeline.md](ingestion-pipeline.md).

The worker opens a new database connection for each task, because Celery forks its processes and a
shared pool does not survive a fork.

## The agent

Every request names an operation. The operation computes a result, the canvas shows it as a card, and
the model explains it. Steps and progress are streamed while the work runs. See
[agent.md](agent.md).

## Models

`groundwork_shared/llm` is the only code that calls a chat model. The API and the worker both use its
`ChatModel` interface, so a new provider is added in one place. Embeddings are separate and always use
the endpoint in `.env`. See [agent.md](agent.md#choosing-a-model).

## Frontend state

| State | Where |
| --- | --- |
| Data from the API | TanStack Query |
| The analyst's workspace | `workspace-store.ts`, saved in IndexedDB |
| Selection and hover | `selection-store.ts` |
| Layout and display settings | `ui-store.ts`, saved in localStorage |

Every change to the structure of the workspace is a typed operation applied by one function,
`applyOperation`. The operations are kept in a log, and replaying the log gives the same workspace.
Undo restores the workspace and its log together.

The workspace is saved in the browser only. It is not sent to the server, and it does not follow the
analyst to another computer.
