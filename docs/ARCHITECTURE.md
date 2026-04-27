# Architecture

This document describes the internal design of Groundwork: the decisions made, the trade-offs considered, and the rationale behind them. It complements the README (what the system does) and CLAUDE.md (how to develop in it).

---

## System components

```
┌─────────────────────────────────────────────────────────────────────┐
│  Browser                                                            │
│  React 19 · TanStack Router/Query · Zustand · Canvas 2D            │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTP / SSE
┌───────────────────────────────▼─────────────────────────────────────┐
│  apps/api  (FastAPI · SQLAlchemy 2.0 async · Alembic)               │
│  routes → services → domain → repositories → infrastructure        │
└──────────┬────────────────────────────────┬────────────────────────┘
           │ Celery tasks (Redis broker)    │ SQL + vector queries
┌──────────▼────────────┐    ┌─────────────▼──────────────────────────┐
│  apps/worker          │    │  PostgreSQL 16   Qdrant   MinIO         │
│  groundwork_worker      │    │  (argument graph)(vectors)(documents)   │
└──────────────────────┘    └────────────────────────────────────────┘
```

### Layer responsibilities

| Layer | Location | Rule |
|---|---|---|
| Routes | `apps/api/groundwork/routes/` | HTTP only: parse, call service, return |
| Services | `apps/api/groundwork/services/` | Business logic: orchestrate repos, no DB/HTTP |
| Domain | `apps/api/groundwork/domain/` | Core types: Pydantic models, enums, Protocol ABCs |
| Repositories | `apps/api/groundwork/repositories/` | Data access only: SQLAlchemy + Qdrant |
| Infrastructure | `apps/api/groundwork/infrastructure/` | Connection lifecycle only |

No layer may import upward (e.g. a service must not import from routes).

---

## Argument graph data model

Toulmin components are stored as relational rows, not as a graph database. Relational SQL provides reliable joins, aggregations, and ordering. Qdrant handles approximate nearest-neighbour search over embedding vectors, which SQL cannot perform.

```
corpus
  └── document (one per uploaded file)
        └── argument (one per extracted Toulmin structure)
              ├── claim         (text + embedding → Qdrant)
              ├── grounds[]     (text, one or many)
              ├── warrant       (text + embedding → Qdrant)
              ├── backing[]
              ├── qualifier
              └── rebuttal[]

argument_similarity (warrant_i, warrant_j, score)   ← pre-computed
argument_cluster    (argument_id, cluster_id)        ← pre-computed
```

Warrant-to-warrant similarity edges are materialised at corpus-processing time and stored in `argument_similarity`. The `.similar()` traversal step executes as a SQL join rather than a real-time vector search.

---

## Processing pipeline

The ingestion pipeline is a Celery chord: all per-document chains run in parallel, then the corpus-level chain runs once they all complete.

```
For each document (parallel):
  parse       → extract text and metadata from PDF/DOCX
  segment     → split into argument-bearing passages
  extract     → LLM structured output (default Llama 3.1 8B) → raw Toulmin components
  verify      → rule checks + LLM self-critique pass
  ground      → attach source text spans to each component
  embed       → embedding model (default nomic-embed-text) → upsert into Qdrant

After all documents complete (sequential):
  similarities     → cosine similarity between all warrant embeddings → SQL
  cluster          → HDBSCAN over claim embeddings → SQL
  communities      → warrant co-occurrence communities → SQL
  relate           → cross-document relation linking → SQL
  resolve_temporal → temporal validity resolution → SQL
  project          → per-substrate UMAP of component embeddings → SQL
  complete         → mark the run finished
```

The pipeline stores no numeric extraction scores — no LLM-emitted confidence values, no
composite quality metrics, and no computed strength. Argument quality is expressed through
categorical signals (warrant `validation_status`, grounds `is_grounded`, qualifier strength,
backing provenance), a structural-robustness grade, and per-claim support/attack tallies.

**Why NullPool in the worker?** Celery forks worker processes. SQLAlchemy's default connection pool is not fork-safe. The worker uses `NullPool` (`groundwork_worker/_db.py`) so each task creates and closes its own connection, avoiding stale pool state across forks.

**Why a singleton AsyncOpenAI client?** The client is stateless and thread-safe. Constructing it once avoids repeated TCP handshakes and keeps the connection warm across tasks in the same process.

---

## Agent pipeline

Every agent request names an explicit operation (there is no free-text channel) and follows a
compute-then-narrate pipeline:

```
operation + selection / authored text
  │
  ▼
deterministic backend   agents/operations.py · agents/hypothesis.py
                        gap detection, structural robustness, warrant alignment, topic-cluster
                        summary, weakness fusion, stance-tally hypothesis grounding;
                        Generate ops add a constrained LLM call validated by pure coercers
  │
  ▼
operation.result        structured payload → rendered as a card in the workspace
  │
  ▼
narration               LLM (openai_model): cited natural-language explanation of the
                        computed results → streams via message.delta
```

**Adversarial search:** `rebuttal` and `weakness` issue an additional semantic search with a
query of the form `"counter-argument challenge rebuttal opposing: <claim texts>"`; the
retrieved counter-arguments join the handle table so the narration and the generated rebuttal
candidates can cite them.

---

## SSE streaming protocol

The agent endpoint streams the following event types:

```
event: route            → {agent, operation, reason}
event: reasoning        → {agent, text}
event: agent.start      → {agent, step_id}
event: search_result    → {argument_ids}
event: citation_map     → {handles[]}
event: operation.result → {operation, payload}
event: message.delta    → {delta}
event: agent.end        → {agent, step_id}
event: agent.done       → {argument_ids, elapsed_ms, exit_reason, steps_completed}
event: error            → {message}
```

`route` announces which narration persona owns the operation. `search_result` carries matched argument IDs for cross-view highlighting. `citation_map` resolves stable component handles (`[A1.W]`) to real node ids so citations bind to exact scatterplot nodes. `operation.result` carries the structured payload computed by the deterministic operation backend (gaps, stability sensitivities, inference chains, hypothesis groundings, generated candidates) that the UI renders as a card alongside the narration. `message.delta` streams the narration token by token. `agent.done` carries the final argument ID set for coordination across views.

`exit_reason` is one of `complete | error`.

---

## Semantic substrates view

The projection view implements semantic substrates (Shneiderman & Aris, TVCG 2006): four non-overlapping regions partitioned by Toulmin role — Claim Space, Evidence Space (grounds + backing), Warrant Space, and Qualifier & Rebuttal Space. Within each substrate, nodes are placed by a per-substrate UMAP projection of their text embeddings, so spatial proximity means semantic similarity *within a role*. Cross-substrate edges (the structural skeleton of each argument) are drawn only for selected or hovered arguments, keeping link clutter at zero during overview and revealing an argument as a thread through the four spaces on demand.

Hovering any node transiently highlights all components of the same argument across the four substrates and draws the edges **incident to the hovered node**; the full argument thread appears for explicit selections. Brushing creates the persistent selection that feeds workspace operations.

---

## Frontend state model

| State type | Tool | Scope |
|---|---|---|
| Server state | TanStack Query | API responses, argument data |
| Coordination state | Zustand + immer | Selected argument IDs shared across views |
| UI state | React local state | Panel open/close, hover, etc. |

Coordination state (the set of argument IDs currently highlighted across all views) is the core shared concern. It lives in Zustand so any view can read or write it without prop drilling.

---

## Key dependencies and rationale

| Dependency | Why |
|---|---|
| FastAPI | Async-native, Pydantic integration, automatic OpenAPI generation |
| SQLAlchemy 2.0 async | Type-safe, async-first ORM; Alembic for migrations |
| Celery + Redis | Mature task queue; chord primitive matches our fan-in/fan-out shape |
| Qdrant | Purpose-built vector DB; supports filtering + payload alongside vectors |
| Canvas 2D | Custom projection view rendering; no external graph library needed at current corpus scales |
| TanStack Router | Type-safe file-based routing with first-class search param support |
