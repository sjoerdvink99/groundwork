# Groundwork: CLAUDE.md

**Update this file (and the linked docs) whenever architecture, conventions, or significant
structure changes.**

## Project overview

Groundwork is a system for exploring Toulmin argumentation structures in document corpora. It
extracts Claim, Grounds, Warrant, Backing, Qualifier, and Rebuttal components from scientific and
policy texts, stores them as a relational argument graph, and exposes them through coordinated
interactive views (a 2×2 semantic-projection "substrate", a React Flow "workspace", a source
reader). Target use cases: intelligence analysis, scientific review, policy analysis.

**Target:** UIST 2027. CHI 2027 declined the paper. It is on arXiv (2611.09840).

## Design requirements

**North star: the typed graph grammar (`docs/formalism.md`) is the arbiter.** Every feature below
must be expressible as an operation on the grammar or as pure presentation over it — or it is cut.
These are the paper's five elicited requirements (**R1–R5**); `docs/interaction-model.md` §5 states
them with citations, and `docs/formalism.md` §4.6 upgrades them to checkable properties P1–P5. Read
both before adding to this list.

- **R1 — Explore document corpus using Toulmin model.**
  The system must support movement between corpus-level patterns, argument-level structures, and source-level evidence.
  Users must be able to summarize broad patterns, inspect local arguments, and drill down into source material without losing context.

- **R2 — Curate claims and rebuttals relevant to arguments.**
  The system must generate candidate claims and rebuttals from selected evidence.
  Users must be able to explore alternative interpretations while deciding which generated components enter the argument structure.

- **R3 — Compare multiple claims and evidence at once.**
  The system must support side-by-side assessment of competing claims.
  Users must be able to compare the evidence, assumptions, qualifiers, and rebuttals that affect the support for each claim.

- **R4 — Test argument logic interactively.**
  The system must represent reasoning as an editable structure rather than a transient model response; users add, remove, merge, split, and reconnect argument components as their understanding changes.
  The system must further let users validate, reject, and revise components — marking claims, evidence, and relations as supported, contradicted, uncertain, irrelevant, or incorrect — and every such edit must take effect immediately in the recomputed tally (no re-prompting).

- **R5 — Trace evidence back to source documents.**
  The system must link each argument component to its source evidence.
  Users must be able to inspect not only the source context for claims and evidence, but also the assumptions and inferential links that connect evidence to claims.

Mapping to the formal properties (`docs/formalism.md` §4.6): **R2**↔P3 (only promotion inserts
structure) · **R4**↔P1/P4/P5 (closure, commuting edits, staleness) · **R5**↔P2 (provenance, citation
as match). **R1** (explore) and **R3** (compare) are carried by pure presentation over the graph —
substrate navigation and the ACH matrix — not by a formal property.

## Docs map (read these before touching the matching area)

| Doc                          | Covers                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `docs/formalism.md`          | The typed graph grammar (paper §4): type graph, operation catalog, semantics, P1–P5 |
| `docs/workbench.md`          | Full workbench UI: workspace, claim chains, edges, semantic zoom, substrate, export |
| `docs/agent.md`              | Agent architecture: SSE protocol, routing, citations, LLM output parsing            |
| `docs/ingestion-pipeline.md` | Extraction pipeline stages, configuration, structured output, standalone runner     |
| `docs/interaction-model.md`  | Paper-facing interaction model + design requirements R1–R5                          |
| `docs/refinement-plan.md`    | What changed for the UIST version and why                                           |
| `docs/scenarios.md`          | Analyst scenarios that drove the design                                             |
| `docs/ARCHITECTURE.md`       | System-wide design decisions and trade-offs                                         |

## Repository structure

```
groundwork/
├── apps/api/          FastAPI backend (Python 3.12, uv)
├── apps/worker/       Celery worker (Python 3.12, uv)
├── apps/web/          React 19 frontend (TypeScript, bun)
├── packages/shared/   Shared Python domain models + the grammar spec
├── .agents/skills/    `extract-corpus`, shared by Claude (via `.claude/skills` link) and Codex
├── deployment/        Docker Compose + Dockerfiles
├── data/              Real evaluation corpora, one folder per use case (gitignored)
├── corpora/           `graphs.dump` — every extracted graph, tracked in git
└── scripts/           Utility scripts (incl. grammar codegen)
```

Corpora come from `data/<use-case>/` through `make pipeline` — there are no seed or
synthetic-corpus scripts, and none should be reintroduced.

Extraction is GPU-bound (~1h per corpus) and runs elsewhere. **The pipeline is fully standalone**:
`make pipeline` needs PostgreSQL, Qdrant and MinIO plus an LLM endpoint — no API, no Celery, no
browser — so all three use-case corpora are extracted on a GPU box into one database and the result
travels back as `corpora/graphs.dump` (Postgres only). `make corpus-load` restores it and
**rebuilds the other two stores** — Qdrant vectors via `backfill_component_vectors.py`, MinIO
objects from `data/` via `restore_document_storage.py`, keyed by `content_hash`. Never commit
Qdrant snapshots or MinIO copies: tens of MB of binary per run, rewritten wholesale each time.
`make corpus-save` writes the dump and captures **every** corpus in the database — so run all three
into the same database and drop abandoned runs first. Merging several dumps is *not* supported:
`pg_restore` has no `--exclude-table`, and a data-only restore into a live schema is FK-order
fragile. See `corpora/README.md`.
`corpus-load` also runs `make corpus-measure` (`backfill_document_char_counts.py`), which re-reads
each document from MinIO to fill `documents.char_count` — the input to the extraction cost estimate,
and `0` for anything uploaded before that column existed.

## Key commands

```bash
make infra          # Start infrastructure (PG, Qdrant, Redis, MinIO)
make setup          # Install all dependencies
make db-migrate     # Run Alembic migrations
make dev            # Start all services in parallel
make lint           # Lint Python + TypeScript (includes grammar-freshness check)
make typecheck      # pyright (api, worker, shared) + tsc (apps/web)
make test           # Run all tests
make grammar        # Regenerate apps/web/src/lib/grammar.gen.ts from grammar.py
make pipeline ARGS="<dir> --name '<corpus>' --use-case science --focus '<what matters>'"
                    # Full extraction pipeline on a folder, no API/Celery (docs/ingestion-pipeline.md)
make pipeline-batch MANIFEST=corpora.toml
                    # Several corpora unattended, one process each, failures isolated
make deploy-build   # Build the production images (api, worker, web)
make deploy-up      # Run the production stack (deployment/README.md)
```

## Deployment

`deployment/docker-compose.prod.yml` is the only deployment artifact: Postgres, Redis, Qdrant,
MinIO, API, worker, and an nginx container that serves the built frontend and reverse-proxies
`/api` to the API — so the two are same-origin and CORS is unused. Only the web port is published.
Images are lockfile-pinned (`uv sync --frozen`), multi-stage, and non-root. Secrets come from
`deployment/.env` (`POSTGRES_PASSWORD` and `MINIO_ROOT_PASSWORD` are required, no defaults).
The database starts empty — Alembic runs on API start, nothing is seeded, and no seed path should
be reintroduced. Corpora arrive only via `corpora/graphs.dump`. Any proxy in front of the stack
must keep `proxy_buffering off`; agent narration and pipeline progress are SSE.
`docker-compose.infra.yml` (`make infra`) remains the local dev stack and is not part of
deployment. Details in `deployment/README.md`.

## Code conventions

- No comments in code. Names and structure must be self-documenting.
- No docstrings, unless required for public library APIs.
- Python: ruff, strict type annotations everywhere. TypeScript: ESLint + Prettier, strict config,
  no `any`.
- Prefer `async/await`; keep functions small and single-purpose; delete unused code.
- **No numeric verdicts, no scores in the UI.** The LLM is never asked for confidence numbers,
  and no computed strength/percentage is ever displayed. A claim's support is a **tally** of
  supporting vs. opposing stance edges (`+n / −m`), never an aggregated number. Prefer
  categorical/structural signals (`validation_status`, `is_grounded`, qualifier strength, backing
  source, stance tallies). Stance-classification confidence is the one LLM-emitted number kept, and
  it is used only to **order** evidence within a stance column — never summed, never shown.
- **Tally, not aggregation.** There is no QBAF, no gradual semantics, no fixpoint. A claim with no
  stance-bearing (non-neutral) evidence renders "No bearing evidence"/"—" in every surface (cards,
  pills, headlines, the exported brief); a claim whose evidence is all opposing reads "Refuted".
  Rankings compare the tally margin (`support − attack`); ties are reported as ties.
- **Terminology: the UI says "claim", never "hypothesis".** The word survives only where it is a
  backend contract (`payload.hypothesis[es]`, the
  stance prompt's `HYPOTHESIS:` label).

## Architecture

- **Backend**: FastAPI + SQLAlchemy 2.0 async + Alembic + Celery
- **Database**: PostgreSQL 16 (all data including argument graph via relational tables)
- **Vectors**: Qdrant (one `groundwork_components` collection, every Toulmin kind, keyword index on `component_type`) · **Queue**: Celery + Redis ·
  **Storage**: MinIO
- **LLM**: `LLM_PROVIDER` picks the default chat provider: `claude` (local Claude Code login,
  `CLAUDE_MODEL`), `local` (Ollama, Llama 3.1 8B) or `openai`; empty follows `OPENAI_BASE_URL`.
  Embeddings are always nomic-embed-text (768 dim) on `OPENAI_BASE_URL`.
- **One model interface**: `groundwork_shared/llm` holds the `ChatModel` protocol (`complete`,
  `stream_text`, `structured`, `verify`) with `OpenAIChatModel` and `ClaudeChatModel`, plus the
  `ModelPool`, retry policies and error messages. Neither app calls a chat model any other way.
  `ClaudeChatModel` runs the `claude` program isolated (no tools, settings, MCP or session) and strips
  `ANTHROPIC_*`/`CLAUDE*` from its environment, so an API key is never billed by accident. A plan is
  for its owner only; the Docker images have no `claude`, so the option hides there.
- **Which model answered is recorded**: `record_answer`/`count_answers` feed `RunMetrics.stage`, which
  writes `models.<name>` into the run metrics and the extraction report.
- **Runtime provider selection**: two independent slots — **`extraction`** (Sources window header)
  drives the pipeline, **`workbench`** (canvas controls) drives agent ops; each is `claude` (model),
  `local` (endpoint + model) or `openai` (API key + model, blank model = `openai_override_model`).
  `PUT/DELETE /llm-session/{slot}`. Either slot swaps to the other provider and back at any time,
  with no restart: re-`PUT`ting an `openai` slot with a blank key keeps the held key (model-only
  change), while going through `local` drops it. Held in API process
  memory only, addressed by an httpOnly `SameSite=Strict` cookie, forgotten on reset / idle TTL /
  tab close / restart — never on disk, never readable from JS. **Chat completions only**;
  embeddings always stay on the env client, because Qdrant's 768-dim vectors cannot survive an
  embedding swap. The worker never receives the key: `run_pipeline` carries only the opaque session
  id and redeems it over `/internal/llm-credentials` with `WORKER_INTERNAL_SECRET` (nginx hard-denies
  that path; a wrong or unset secret 404s). See `docs/agent.md` §Runtime provider selection.
- **Structural parse**: documents go through **docling** (worker-only), producing a layout-aware
  block model persisted to `document_blocks` — reading order, section paths, page/bbox, and tables
  with real row/column structure, captions and footnotes. The concatenation of block texts in
  reading order **is** the canonical document text; it is not stored separately. `segments` are then
  built over blocks and persisted, so Celery payloads carry ids, never content. Two invariants hold
  end to end: `text[char_start:char_end] == text` for every block and segment, and every component
  carries a verbatim `quote` anchored to absolute offsets (`quote_start`/`quote_end`/`block_id`) —
  except an inferred warrant, whose absent quote *is* the signal. There is no fuzzy text matching
  anywhere in the system. `groundwork_shared.measure` is the separate **cheap** metadata path (no
  layout model) that the API runs at upload. `docs/ingestion-pipeline.md`.
- **The reader shows a view of the blocks, never the raw text.** `services/reader/` in the API turns
  `document_blocks` into typed elements (`domain/reader.py`) on every read and stores nothing.
  `furniture` drops running headers and stray symbols but never quoted text, `arrangement` joins
  paragraphs split by a page or a float, `headings` infers levels (docling gives every PDF heading
  level 1), and `tables` reads the markdown back into cells. `SourceText` keeps the stored offset of
  every character, so quotes still land after the text is cleaned. All text, including table cells, is a
  `MarkedText`. The web app (`features/sources/reader/`) only renders. New clean-up rules belong here
  and not in the pipeline, because changing block text moves every stored quote.
- **Spacing is repaired from the PDF.** Docling writes "ef fi cacy" and "medianfollow-up".
  `source_text.clean` aligns the letters with the page text of the stored PDF and takes its spaces.
  Without the file in MinIO the reader still works, without figures or repair.
- **Tables are evidence, not a node kind**: a table becomes one `grounds` row with
  `grounds_type = tabular`, carrying an LLM one-sentence reading as `text`, the markdown verbatim as
  `quote`, and `table_data` (markdown, caption, footnotes, dimensions, truncation). Referenced tables
  attach to the claims of the prose that cites them after a bears-on-claim adjudication; unreferenced
  tables get a table-native extraction. The grammar stays six kinds plus `theme`.
- **Figures are evidence too**, as `grounds_type = figure`. `groundwork_shared/figures.py` finds each
  figure, its captions and its page region, for both the reader and the pipeline. Only a figure with a
  label ("Fig. 2") becomes a `SegmentKind.FIGURE` segment. The model sees the cropped image
  (`LlmMessage.images`); a model without vision (`reads_images` is false for local models) gets the
  caption only. `text` is the reading and `quote` the verbatim caption. The model reports printed
  numbers and never estimates one from a curve, and the ground check sees the same image.
- **Tables and figures share one path** (`extraction/exhibits.py`): attach to the claims of the prose
  that cites them (`references.py`), otherwise extract an argument from the exhibit itself.
- **The corpus has an extracted layer and an annotated layer.** `origin` on every component says which.
  An analyst labels text in the reader (`services/annotation.py`, `features/sources/reader/useLabelling.ts`).
  Labels only add, and only labels can be removed. An annotated claim opens an argument with no
  segment, so `Argument.segment_id` is nullable, and subtypes nobody stated are NULL. A new extraction
  keeps labels and anchors them again (`extraction/annotations.py`); `corefer` never drops them.
- **`groundwork_shared/components.py` defines what is indexed** in Qdrant, for the worker and the API.
- **Extraction cost estimate**: `documents.char_count` is captured at upload (the cheap measure path
  runs on the bytes already in hand), and `GET /corpora/{id}/extraction-estimate` models the
  pipeline's call profile into a **low/high dollar range** — never a single figure, because segment
  yield is unknowable in advance. Local slots report no API cost.
  `docs/ingestion-pipeline.md` §Cost estimates.
- **The graph holds what the document says.** A qualifier is the author's own wording with the strength
  of that wording, a rebuttal is only one the author states, and an argument without grounds is
  dropped (`is_valid_argument`). The critical questions add their findings to the warrant's
  `reasoning_trace` and change no component. Verification replaces a warrant only when it is wrong.
- **Every component is readable alone.** Extraction, table reading and the fact check receive the first
  3,000 characters of the document (`document_opening`), so a claim says what "BEMPEG" is. Without that,
  neither search nor `relate` can connect documents that name one thing differently.
- **`relate` compares each claim with its nearest claim in every other document** (`nearest_pairs`), up to
  `RELATE_MAX_PAIRS`. A fixed similarity cutoff left Immunology with 11 candidate pairs out of 15,279.
  The model may answer that a pair is unrelated.
- **Run metrics**: every stage counts through `RunMetrics` into the `run_metrics` table with an
  atomic upsert (correct across parallel Celery processes, no Redis dependency), folded into
  `pipeline_runs.metrics` by `complete`. Yield, quote-location rate, warrant statuses, table
  attachment and per-stage timings are measured, not estimated. `make pipeline` prints the report.
- **Live pipeline progress**: the worker's `StageReporter` protocol has two implementations — the
  CLI's `ConsoleReporter` and `RedisReporter`, which publishes the *same* per-item detail
  (`stage_started`/`advanced`/`finished`, with `document_id` so parallel documents stay
  attributable) to `pipeline:{run_id}:progress`, relayed by `GET /pipeline/{run_id}/stream` as SSE.
  `mark_stage` is the only writer of `runs.stage`/`progress`. The Sources window's
  `PipelineProgress` strip shows one bar and expands to the CLI's detail.
  `docs/ingestion-pipeline.md` §Live progress.

Backend layer rules — `routes/`: HTTP only · `services/`: business logic, no DB/HTTP knowledge ·
`domain/`: Pydantic models, enums, Protocols · `repositories/`: data access only ·
`infrastructure/`: connection lifecycle only.

`packages/shared/groundwork_shared` is the canonical source for cross-package enums and models
(`OperationType`, `Stance`, the grammar). Never duplicate its enums locally.

## The grammar (formal core — `docs/formalism.md`)

The workbench is founded on a typed graph grammar; **every structural interaction is an operation
on it**, and new features must be expressible as one of its operations or be cut.

- **Spec**: `groundwork_shared/grammar.py` is the single source of truth — `NodeKind` (six Toulmin
  kinds + `theme`), `EdgeKind`, the `ADMISSIBLE` typing table, `AUTHORABLE_EDGES` (doubling as
  relation-inference preference order), `CORPUS_RELATIONS` (cross-argument, extraction-only),
  `GraphOperation`/`Actor` (RECORD is the only agent-actor
  operation), `Proposal`/`validate_proposal`, `check_well_formed`. `make grammar` regenerates
  `apps/web/src/lib/grammar.gen.ts` (data) consumed by `apps/web/src/lib/grammar.ts` (logic);
  `make lint` and `test_generated_typescript_is_fresh` fail if it drifts. `types.ts` derives
  `ToulminComponentType`/`ToulminEdgeType` from the generated kinds.
- **Operation log**: `stores/workspace-ops.ts` holds the workspace state types, the
  `OperationRecord` catalog (MATERIALIZE, AUTHOR, LINK, RELABEL, DELETE, GROUP, INTERPRET,
  DISSOLVE, OVERRIDE, SET_ASIDE, ASSESS, PROMOTE, RECORD), and the single pure reducer
  `applyOperation` (guards actor + admissibility + cardinality, e.g. GROUP requires ≥2 members;
  ill-typed edits are rejected, not repaired). `workspace-store.ts` actions are thin record
  constructors that dispatch through it and append to the persisted, uncapped `Workspace.log` (a truncated log cannot replay).
  Folding the log replays the state (tested). Position moves and streaming updates are
  presentation, not operations, and stay unlogged; card stance edits are diffed into
  OVERRIDE/SET_ASIDE records by `curateResult`.
- **Typed proposals**: generators emit `kind` + `links`, validated by `validate_proposal` before
  streaming. Promotion goes through `promoteCandidate` (`features/workspace/add.ts`) → `promote`
  (PROMOTE), which materializes admissible links and places the pill **beside its first on-canvas
  link target**.
- **Staleness**: `WorkspaceResult.matchSignature` hashes theme membership + matched arguments +
  assessments; the claim bar's retest chip fires on any invalidating edit.
- Property tests P1–P5 (closure, replay, analyst authority, commutation, staleness):
  `apps/web/src/stores/__tests__/workspace-ops.test.ts` + `packages/shared/tests/test_grammar.py`.

## Agent layer (details: `docs/agent.md`)

**One registry.** `OPERATIONS` in `agents/operations/__init__.py` maps each `OperationType` to a
persona and an async function `OperationContext -> OperationOutcome`. `runtime.run_turn` is generic,
streams steps through a `Reporter` while the operation runs, and cancels the work when the stream
closes. Events are `reasoning`, `progress`, `citation_map`, `operation.result`, `message.delta`,
`message.reset`, `error`, `agent.done`. Adding an operation never touches the runtime.

**Operation-only, no chat surface.** `AgentRequest.operation` is required; the runtime runs a
deterministic backend over the exact selection, then streams an LLM narration (SSE) into a
`ResultNode` card. Nine operations (`summarize`, `trace`, `compare`, `gap`, `stability`,
`weakness`, `rebuttal`, `complete`, `claim`) act on a corpus/workspace selection, plus three
authored-input ops (`evidence`, `weigh`, `impact`) handled by `agents/operations/grounding.py`, which
classifies each retrieved component's stance and **tallies** supporting vs. opposing evidence per
claim (the tally is then a pure function of the stances, computed client-side by `tallyOf`). `stability`/`weakness` are
**structural** checks (missing warrant/backing, unaddressed rebuttal, single-ground fragility), not
numeric. Generated candidates never auto-enter the canvas — promotion is always an explicit click.

One further op, **`inquire`** (`run_inquiry` in `agents/operations/inquiry.py`), answers a free-text question
grounded in the corpus: the command bar's interpreter classifies an utterance as an **`ask`** and
enqueues it, the backend pools the analyst's selection, or a semantic search when nothing is selected, and
the analyst persona streams a cited answer (numbered plans allowed) into a `ResultNode`. It is a
deliberately **out-of-grammar convenience** — a Query-shaped read that **writes no structure** (no
`OperationRecord`, no promotion), so the typed graph grammar and P1–P5 are untouched; correctness
rests on the handle table (only handles in `citation_map` become links). The `InquireCard` lists the grounding sources so the pool is auditable.

Two further one-shot, non-streaming helpers sit outside the grammar the same way, each a single
call that reads nothing from the database: **`POST /gist`** (`agents/gist.py`) labels a hovered
region of the substrate, and **`POST /draft`** (`agents/draft.py`) rephrases an analyst's rough
note as a well-formed component of a given Toulmin kind, given the pill's linked neighbours as
context. `/draft` **writes nothing** — its reply is reviewed beside the analyst's own text in
`AuthoredText`, and only their explicit commit becomes an AUTHOR operation.

## Frontend (details: `docs/workbench.md`)

- TanStack Router (file routes) · TanStack Query v5 for server state · Zustand + immer for UI
  state · Tailwind with design-system tokens (never hardcode `bg-white`, `zinc-*`, or raw hex).
- Feature modules in `src/features/{feature}/`; workspace state + op log in
  `src/stores/workspace-store.ts` / `workspace-ops.ts` (IndexedDB, per corpus).
- **Undo** (`workspace-history.ts`) restores workspace and log together, so replay still holds. All
  changes made in one event are one step. Never write to `workspaces` outside `edit`/`amend`.
- **`WorkspaceCanvas.tsx` only composes hooks** (`useCanvasNodes`, `useCanvasSelection`,
  `useNodeMenus`, `useConnections`, …). Put new behavior in a hook, not in the component. Agent
  requests are built in `requests.ts`.
- **Sources is a window**, not a panel: `features/sources/SourcesControl` in the navbar (document count,
  extraction progress) and the project menu open `SourcesDialog` (`ui-store.sourcesOpen`, not
  persisted). Uploads live in `useDocumentUploads`, outside the dialog, so closing it loses nothing.
  `reader/` shows the full document (see Architecture).
  Nothing in the window writes hover state, because the views it would light up are behind it; clicking
  a mark still selects. Every modal uses `components/Dialog.tsx` (inert page, focus return, topmost-only Escape).
- Spaces collapses and resizes (`ui-store.spacesPanel`). `SpacesHeader` holds the lens chip with
  its counts once; panel headers carry only a title and a composition pill.
- Pills are placed `PILL_ROW_STEP` apart (`layout.ts`), which is taller than any pill at any zoom.
- Layout: Workspace (command-bar strip above a React Flow canvas with
  floating overlays: claim status cluster, controls (add-node menu, zoom, tidy, balance,
  export, settings — the gear holds zoom detail + the workbench model, keeping the strip to
  actions) + edge legend, minimap; the
  command bar turns an utterance into a typed gather/frame/unclear directive via
  `POST /corpora/{id}/command`, executed as MATERIALIZE/AUTHOR — never free prose onto the
  canvas) | Substrate (2×2 projections with
  themes, phantoms, stance lens). Semantic zoom, node glyphs, claim chains, collapsed arguments,
  tidy layout, edge encoding, and export are specified in `docs/workbench.md`.
- **Substrate encoding is a configurable grammar of graphics** over the typed graph (the
  Vega-Lite analogy the paper draws in formalism §4, made real): each panel's X/Y axes, color, and
  legend-click filter can be re-bound to any node attribute (subtype, validation status, qualifier
  strength, backing source, document, topic, time, stance — never LLM confidence) via
  `projection-view/attributes.ts` + per-panel `panelEncodings` in `ui-store`. The color channel
  defaults to **none** — shape already says what a node *is*, so color is free for whatever the
  analyst binds. Pure presentation, so
  the formal core is untouched; the active color encoding is mirrored onto corpus workbench pills as
  a swatch **and onto the source reader's highlights + document spine** (the "visual bridge",
  `projection-view/bridge.ts` — one encoding across all three views). Details in `docs/workbench.md`.
- **Substrate relation provenance.** The 2×2 panels draw four kinds of line and they must stay
  distinguishable **by dash + arc + arena, not by kind hue**: **argument structure** (solid, one
  muted ink, always crossing panels), **corpus relations** (dashed, arced, also **one muted ink** —
  the cross-argument `CORPUS_RELATIONS`, which are claim↔claim and so sit *within* the claims panel;
  the specific relation is named on hover in `RelationLegend`, not by color — reusing
  `RELATION_STYLES`' green/red here collided with the stance meaning of those colors; separately
  dismissable via the **Claim relations** toggle in `ProjectionSettings`), authored links (solid,
  relation-colored, arrowheaded), and
  **computed stance** (dashed green/red, `StanceEdgeOverlay` + `stance-edges.ts`) which is derived
  from a result payload and stored nowhere. A phantom's placement spokes are dotted, are *not* a
  relation, and are suppressed once that claim has a verdict. Stance edges are scoped to the hovered
  claim — never the whole pool (see the gotcha below). Brushes in different panels **intersect by
  argument** (narrow the selection), they do not union (`syncBrushSelection`).
- **Substrate hover surfaces are opt-out.** Dwelling ~1.4 s inside **any bounding box around nodes**
  — a theme hull, or a plain resting **brush rectangle** (`gistRegionAt`, hull first then brush,
  ≥2 nodes) — opens `RegionGistTooltip`: one LLM line (`POST /gist`, `agents/gist.py`) on what those
  nodes are collectively about, cached per region + member set. It renders immediately showing
  "Summarizing…" and never waits on the model. The dwell is a pointer-settling timer re-armed
  past an 8px tolerance; it must **not** be gated on "nothing else is hovered" (in a dense theme
  every pixel is within the node radius, which made it unreachable), nor by a **resting brush** or
  **`suppressTooltip`** — all three are true right after "Group as theme", which is exactly when the
  analyst wants the summary. The node tooltip wins instantly and is suppressed once the gist is up.
  Both it and the node tooltip are toggleable in `ProjectionSettings`
  (`ui-store.showThemeGist` / `showNodeTooltip`, persisted). Pure presentation: it reads the graph,
  writes no structure, records no operation. Placement for all three tooltips is `placeTooltip`
  (`projection-view/tooltip-placement.ts`).
- **Balance view** (`features/workspace/balance/`) is a workspace presentation mode: claim pills
  become "centers" with a support/oppose basin whose field size reflects the evidence tally;
  dragging an evidence pill into a zone assigns its stance to that claim (single-assignment —
  support one claim, set aside for the rest) via the **existing** `curateResult` → OVERRIDE/SET_ASIDE
  path, so a drop is logged and re-tallied identically to drawing an authored
  link. Discrete stance only — no numeric field is displayed.
- **Comparison** (`compare` op) profiles N selected arguments side by side (roles present out of
  four, structural robustness, shared reasoning via warrant alignment) in `CompareCard`; N-claim
  ACH `weigh` scales to ≥3 claims. See `docs/workbench.md` + `docs/agent.md`.
- **Evidence is component-level, not argument-level.** The hypothesis ops retrieve grounds,
  backing, rebuttals and claims as individual stance-bearing pieces keyed by `component_id`; an
  `EvidencePiece` carries `component_id` + `component_type` + `text` + `stance` + `confidence` (the
  order-only sort key), the ACH matrix has one row per component, and promotion materializes each as
  its true Toulmin kind. Frontend keying goes through `pieceKey()`
  (`lib/evidence.ts`), which falls back to `argument_id` so workspaces saved before
  the migration keep working.
- **The evidence pool is diversified across documents, never a flat top-k.** A single
  nearest-neighbour query over the claim text lets the majority voice of a corpus fill the pool: on
  the Immunology corpus (five lab papers, one clinical trial) the old flat top-12 returned 10/1 with
  the trial's outcome evidence absent entirely, because an abstract claim ("improves patient
  outcomes") sits far from numeric grounds ("27.7% versus 36.0%"). `retrieve_evidence`
  (`agents/operations/retrieval.py`) now searches to `_SEARCH_DEPTH`, round-robins candidates across source
  documents (`_interleave_by_document`), and in `_apply_quota` **admits each document's first piece
  unconditionally** before capping the rest at `_PER_DOCUMENT_LIMIT` under the type quota. The
  unconditional first slot is the load-bearing part: with more source documents than
  `_TYPE_QUOTA["claim"]`, interleaving alone still lets the majority fill the quota before a
  dissenting source is reached. The limits are 12 per document and 48 in all, because the stance judge
  drops what does not bear, while a limit of 5 filled up with pieces that only share words with the claim. Guard: `test_retrieve_evidence_reaches_a_document_the_ranking_buries`.
- **Retrieval must be reproducible, so every ranking needs a tiebreaker.** `rank_components`
  ordered only by `ts_rank` and `_fuse` sorted only by RRF score. Both tie constantly on corpora
  with near-duplicate phrasing (the legal corpus has dozens of variants of "failed to submit
  Kelley's fingerprints"), and Postgres is free to return tied rows in any order, so the same claim
  returned a different evidence pool run to run and a documented result could not be reproduced.
  Both now break ties on `component_id`. Guard: `tests/test_search_ranking.py`. Immunology hid this
  because it has few ties; a stable result on one corpus is not evidence of determinism.
- **The reducer is the only writer of stance.** Every stance change (card click, drawn link, removed
  pill, balance drop) is an OVERRIDE or SET_ASIDE record applied by `applyOperation`; nothing
  patches a payload directly, so replaying the log reproduces the live workspace exactly
  (`workspace-store.test.ts`). `updateResult` carries the agent's stream only and mirrors it into
  the RECORD entry.
- **Support is a count, computed nowhere but `tallyOf`** (`lib/evidence.ts`). Payloads carry no
  stored counts; there is no strength field, no `contribution`, no
  `decisive_component_id`. Ranking is by `support − attack`; the pill, cards, matrix, and exported
  brief all render `+n / −m` or a categorical tier (Supported / Contested / Refuted / No bearing
  evidence).

## Hard-won gotchas (do not relearn these)

- **Every Celery task routes to `default` or `llm` — never to Celery's built-in `celery` queue.** A
  worker started without `-Q` used to bind to `celery` alone and silently consume *nothing*: uploads
  sat at "Pending processing" forever, `pipeline_runs.stage` froze at `parsing`, and no error
  appeared anywhere because the tasks were sitting unconsumed in Redis. Three things now prevent it:
  `TaskQueue` (`groundwork_shared.enums`) is the single source of the queue names; worker `app.py`
  declares `task_queues` from it + `task_default_queue=default`, so a bare `celery worker` consumes
  both (prod's explicit `-Q default,llm` still narrows); and `POST /corpora/{id}/pipeline` calls
  `uncovered_queues()` first, returning **503 instead of a black-hole 202** when no worker consumes a
  required queue. That check **fails open** — a slow or unreachable broker inspect must never block a
  legitimate run. `test_queues.py` asserts routed ⊆ declared, which is the regression guard.
- **A document deleted mid-run is a skip, not a failure.** `parse_document` returns
  `{"skipped": True}` rather than raising when the row is gone; `segment`/`extract` pass that payload
  straight through, and `embed` still increments `processed_documents` so the run completes with an
  honest count. `parse_stored_document` keeps raising — for the standalone CLI a missing document is
  a genuine bad-id error. Without this, deleting one document failed the entire run.
- **Discourse markers bind a passage to its predecessor — they never split it.** `therefore`
  separates a claim from grounds that just preceded it, `because` separates grounds from their claim,
  `however` separates a rebuttal from what it rebuts. The old segmenter cut *before* the marker
  sentence, severing exactly the pairs Toulmin is about. `segment_blocks` now extends past the soft
  budget when the next block opens with one. It looks like an inverted condition; it is not.
- **A table is `grounds` with a subtype, never a seventh node kind.** `GroundsType.TABULAR` keeps
  the typed graph grammar at six Toulmin kinds plus `theme`, so `ADMISSIBLE`, `check_well_formed`,
  P1–P5 and `grammar.gen.ts` are all untouched. Adding a node kind to carry tables would be a
  formalism change masquerading as a pipeline fix.
- **Open a PDF only through `groundwork_shared/pdf.py`, and close every page.** PDFium is not thread-safe
  and pypdfium2 pages are freed by the garbage collector on any thread. A page left open crashed the
  whole API process. `open_pdf` holds the lock and every page, text page and bitmap is closed inside it.
- **A failed model call is an error, never an empty finding.** Stance runs in batches of 8, a skipped
  item is asked again once, and an item still unjudged is left out of the tally and reported.
  `MODEL_ERRORS` become an `error` event or a 502 with `describe_failure`; returning neutral stances told the analyst "No
  bearing evidence" when nothing had been judged.
- **The API's Celery app must set `task_default_queue`.** The worker's setting does not reach the
  producer; without it `run_pipeline` lands on `celery` and the run stays `queued` forever.
- **Claude can restart an answer midway.** A safeguard stop (`model_refusal_fallback`, seen on
  Immunology text) makes Claude Code answer again on an older model. `stream_text` yields
  `StreamRestart` and the card drops the withdrawn text; without it both answers were joined.
- **An extraction never falls back to another model silently.** A lost session raises
  `SessionModelUnavailableError`; it used to run on the default model instead of the chosen one.
- **Commit before dispatch, delete rows before objects.** Routes use `DbSession`
  (`scope="function"`), so the transaction commits before the response is sent, and the pipeline
  route commits its run before `send_task`. Deletes go through SQL `DELETE` so Postgres cascades
  apply; vectors and the stored file are removed only after the row is gone.
- **In `relate`, B acts on A.** The prompt defines the relation as claim B supporting, attacking or
  refining claim A, so pairs are ordered oldest first and B is stored as the source. Storing A
  reversed every temporal defeat.
- **Concurrency never writes inside the gather.** `gather_bounded` returns results; the caller
  applies them to ORM objects and commits once. Writing to a shared `AsyncSession` from concurrent
  tasks corrupts it.
- Local-model structured output needs the **required-but-nullable** JSON schema
  (`strict_schema` in `groundwork_shared/llm`); plain optional schemas make small models return `{}`.
  Never pass schemas via `extra_body={"format": …}` — Ollama's `/v1` ignores it. The extraction
  schema is now `{passage_kind, arguments[], temporal_scope}`: the required enum forces the model to
  commit instead of satisfying the grammar with an empty list, and it doubles as the measured yield.
- **Which provider is active is never an env question.** `OPENAI_BASE_URL` says what the server was
  started with; the analyst's slot says what to use *now*. `build_model` branches on
  `LlmEndpoint.provider`, temperature is dropped by model name, and the worker's credential
  cache is TTL-bounded (30 s) and its models keyed by `LlmEndpoint` — a session id outlives
  a reconfigure, so anything keyed by session alone pins the worker to the first provider it saw.
- SQLAlchemy: never `async with session.begin()` after a prior `execute` on the same session —
  autobegin makes the nested `begin()` raise `InvalidRequestError`.
- **LLM array parsing must tolerate truncation** (`extract_json_array`); a missing `]` once
  silently zeroed every support score. Prompt additions go in the **user** turn, never appended
  after the system prompt's final output contract.
- **Citation-map keys are bare handles** (`"A1.W"`); narration carries bracketed `[A1.W]` — strip
  brackets on every lookup. Raw UUIDs must never appear in the UI.
- Pills must not use `overflow-hidden` on their root — it clips `ConnectHandles`.
- **Computed cards and their narration must agree.** Competing claims carry stable labels
  (`C1`, `C2`, …) on the payload; `_weigh_context` lists them in card order and ends with a
  binding `VERDICT:` line, because a narrator given only rank-ordered text invents ordinals and
  crowns the wrong claim. Any new op whose card ranks things owes the narrator the same labels +
  verdict. Narration written before an analyst override is marked stale (`verdictSignature`),
  never silently left to contradict the recomputed figures.
- Hypothesis ops must **not** auto-select their retrieval pool in the substrate — the stance lens
  is the only global substrate effect (selection drew the full cross-space edge fan and drowned
  the panels).
- Streaming store writes are throttled (`STREAM_FLUSH_MS` in `useOperationRunner`); per-chunk writes
  froze the canvas during generation.
- **The LLM session lives in API process memory, so `uvicorn --reload` drops it on every file
  save** — as does the idle TTL and any restart. `useLlmSession`/`useExtractionEstimate` therefore
  run at `staleTime: 0` with `refetchOnWindowFocus`, and `ModelControl` refetches on open: a
  mutation's `setQueryData` must never be the last word, or the panel keeps claiming "OpenAI" while
  the backend has silently reverted to the env default (the cost line, fetched fresh, then
  contradicts the header).

## Toulmin component shapes (shape is the node channel, color is the relation channel)

`lib/shapes.ts` + `components/KindMark.tsx` are the single source. One mark per kind, **all in one
ink** (`MARK_INK`) — never per-kind colors, which is the redundant channel the shapes replaced.
Used identically in workspace pills, semantic-zoom glyphs, the four
substrate panels, phantoms, tooltips, legends, and the add-node/edge-drop menus. There is **no
six-mark argument fingerprint** on pills — it was removed as clutter at every zoom tier; a pill
whose argument has components off-canvas carries a plain `+n more` button instead. Geometry is
equal-area, defined once (`markPath` for SVG, `traceMark` for canvas, `markRadius` to fit a box).

| Component | Mark              | Reading                                                    |
| --------- | ----------------- | ---------------------------------------------------------- |
| Claim     | circle            | the assertion, the focal point                             |
| Grounds   | square            | the footing it stands on                                   |
| Warrant   | triangle          | the inferential bridge lifting grounds → claim             |
| Backing   | diamond           | grounds' square rotated — it stands under the *warrant*    |
| Qualifier | bar               | a hedge/level on the claim                                 |
| Rebuttal  | inverted triangle | the warrant inverted — force against the claim             |

Color is reserved for **relations** (`RELATION_STYLES` on edges), **computed stance** (green/red),
assessment status, and whichever substrate attribute the analyst binds to the color channel — whose
default is now **None (shape only)**. `TOULMIN_COLORS` (`lib/colors.ts`) survives as that relation/
stance palette and in the source reader + result cards; it must not come back as node fill.

| Component | Color | Hex     |
| --------- | ----- | ------- |
| Claim     | Blue  | #3B82F6 |
| Grounds   | Teal  | #14B8A6 |
| Warrant   | Amber | #F59E0B |
| Backing   | Green | #22C55E |
| Qualifier | Gray  | #9CA3AF |
| Rebuttal  | Red   | #EF4444 |
