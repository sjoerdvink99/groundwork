# Agent Architecture

Every agent capability is reached **headlessly** from the workspace: an operation streams over
Server-Sent Events into a result node on the canvas. There is no chat surface. The agent's job is
to run a deterministic analytical backend over the analyst's exact selection and then narrate the
result with component-level citations.

---

## Entry point

```
POST /api/v1/corpora/{corpus_id}/agent
```

`agent_stream()` in `services/agent.py` is the top-level async generator. It receives an
`AgentRequest` and yields SSE frames (see `docs/ARCHITECTURE.md` for the event protocol).

| Field                   | Type                                | Description                                            |
| ----------------------- | ----------------------------------- | ------------------------------------------------------ |
| `messages`              | `list[AgentMessage]`                | The operation label (single user turn)                 |
| `selected_argument_ids` | `list[str]`                         | Argument UUIDs from the workspace selection            |
| `authored_claims`       | `list[{id, text}] \| None`          | Analyst-authored claims/notes (hypothesis ops)         |
| `use_case`              | `intelligence \| science \| policy` | Controls the narration persona                         |
| `operation`             | `OperationType`                     | Named operation (e.g. `stability`, `weigh`) — required |
| `hint`                  | `str \| None`                       | Directional free text for hint-capable ops             |

Every request carries an explicit operation; the natural-language inputs are the analyst's authored
claims, evidence notes, theme interpretations, and command-bar utterances — which become structure
(gather/frame) with one exception: a command-bar `ask` utterance drives the `inquire` op and yields
a cited **report**, not structure (see the command interpreter below). That report writes nothing to
the graph, so the formal core is untouched; it is the single, deliberate free-text channel and it is
read-only.

---

## Command interpreter

```
POST /api/v1/corpora/{corpus_id}/command
```

The workspace `CommandBar` sends `{utterance}` and gets back exactly one typed directive
(`services/command.py` → `agents/command.py`), never prose for the canvas:

- `gather` — `{reply, query, kinds[], count, argument_ids[]}`: the interpreter names the
  retrieval topic, component kinds ("evidence" → grounds), and how many components the analyst
  asked for ("one backing" → 1; null when unstated); the backend resolves the pool with
  `semantic_search`. The client MATERIALIZEs the count best-ranked matching components from its
  cached argument graph.
- `frame` — `{reply, claims[]}`: 1–3 declarative claim statements for a posed question (a
  yes/no question yields the claim and its opposite). The client AUTHORs them as claim pills.
- `ask` — `{reply, question}`: the analyst wants a written answer, synthesis, or step-by-step
  plan reasoned over the corpus, not new pills. The client enqueues the **`inquire`** operation
  (see below) with the question as its hint; the answer streams into a `ResultNode`. This is the
  one interpreter outcome that produces a report rather than structure.
- `unclear` — `{reply}` only; nothing executes.

`coerce_directive` (pure, tested) validates the LLM's JSON — unknown kinds are dropped, claims
are capped at 3, anything malformed degrades to `unclear` — and `extract_json_object`
(`agents/parsing.py`) tolerates prose-wrapped or array-wrapped objects. The interpreter has no
tools and no memory; each utterance is a single classification call at temperature 0.

---

## Component drafting

```
POST /api/v1/draft
```

`{kind, seed, context[]}` → `{draft}`. A one-shot, non-streaming, out-of-grammar helper for the
authored pills' `AuthoredText` editor: it turns the analyst's rough note into one well-formed
sentence of that Toulmin kind, given the kind's definition (`_KIND_GUIDE`) and the text of the
pill's linked neighbours on canvas. Like `/gist` it takes no corpus id, touches no database, and
does no retrieval — it only rephrases what it was handed, and the prompt forbids inventing
findings, numbers, sources, or dates. `clean_draft` (tested) takes the first non-empty line and
strips bullets, quotes, and the `Warrant:`-style kind label small models like to prefix.

It **writes nothing**. The reply is shown for review beside the analyst's own text and only their
explicit commit becomes an AUTHOR operation, so the grammar and P1–P5 are untouched — the same
stance as `inquire`.

---

## SSE event protocol

```
event: route            → {agent, operation, reason}
event: reasoning        → {agent, text}          honest, deterministic step narration
                                                 (captured onto WorkspaceResult.reasoning and
                                                  rendered as a trace on the ResultNode — do not
                                                  drop it, it is the only proof that analyst
                                                  themes changed retrieval)
event: agent.start      → {agent}
event: search_result    → {argument_ids}          retrieval pool (workspace ops do NOT select
                                                 it in the substrate — the stance lens is the
                                                 only global substrate effect)
event: citation_map     → {handles[]}             handle → {argument_id, component_id, number, …}
event: operation.result → {operation, payload}     deterministic backend result (cards)
event: message.delta    → {delta}
event: agent.end        → {agent}
event: agent.done       → {argument_ids, elapsed_ms, exit_reason}
event: error            → {message}
```

`exit_reason` is one of `complete | error`.

---

## Routing

`agents/routing.py` is the operation → narration-persona owner map (`OPERATION_OWNER`):

- **analyst** (READ) — summarize, trace, compare
- **evaluator** (JUDGE) — gap, stability, weakness, and the hypothesis ops (evidence, weigh, impact)
- **generator** (BUILD) — rebuttal, complete, claim

The personas differ only in narration stance; there is no tool-calling loop and no
conversational mode.

---

## Operations

Every operation runs a deterministic backend over the exact selection
(`agents/operations.py`): structural gap detection, structural-robustness analysis, argument comparison,
trace reconstruction, topic-cluster theme summarization, weakness fusion, and
adversarial counter search. **`compare`** (≥2 selected arguments) emits a payload with two parts —
per-argument **profiles** (`_compare_profiles`: roles present out of four, `structural_robustness`
verdict + most load-bearing component, Toulmin component counts) and **warrant-alignment pairs**
(`compute_warrant_pairs`, the shared/conflicting reasoning) — rendered by `CompareCard` as an
arguments×dimensions comparison. The N-claim ACH `weigh` matrix (`WeighMatrix`, `weigh-matrix.ts`)
scales to any number of competing claims. The three Generate operations add a constrained LLM call whose
output is validated by pure `coerce_*_candidates` functions: `claim` proposes claims grounded
in the selected evidence, `rebuttal` proposes attacks (claim/grounds/warrant level) grounded in
retrieved counter-evidence handles, and `complete` drafts the missing component per detected
gap. The backend's structured payload is emitted as `operation.result` (rendered as a card) and
injected into the narration context; the narrator never invents the numbers it reports, and
generated candidates enter the analyst's canvas only by explicit promotion.

Hypothesis operations (`agents/hypothesis.py`) ground analyst-authored text in the corpus.
**The unit of evidence is the Toulmin component, not the argument.** `_retrieve_evidence`
fuses a dense query over `groundwork_components` (filtered to grounds/backing/rebuttal/claim)
with the lexical arm (`SearchRepository.rank_components`, Postgres `plainto_tsquery` +
`ts_rank`) by reciprocal rank fusion, drops components under `_MIN_EVIDENCE_WORDS`, then
applies `_TYPE_QUOTA` so a claim-heavy corpus cannot crowd out rebuttals. Components of the
analyst's themes seed the pool first. Each candidate is presented to the stance classifier
prefixed with its Toulmin role (`agents/stance.py`, batched, support/attack/neutral with an
ordering confidence), and the result is a per-claim **tally** of supporting vs. opposing
components keyed by `component_id`, so two components of one argument are two stance-bearing
items that can bear oppositely. Pieces carry `component_id`, `component_type`, the component
handle (`A2.G1`), `text`, `stance`, and `confidence` (order-only). No aggregated strength is
computed. After an analyst override the tally is recounted in the
client (`tallyOf` in `lib/evidence.ts`), with no request and no model call; pieces are keyed by
`component_id`, falling back to `argument_id` for payloads saved before the component migration.

**The card and the narration must never disagree about who wins.** Competing claims carry a
stable label (`C1`, `C2`, …) assigned in authored order by `run_hypothesis_operation`, emitted
on the payload (`label`) and rendered as the matrix column header, the ranked-view badge, and
the crown banner. `_weigh_context` lists the claims **in card order, not rank order**, then
states `RANKING` (by tally margin `n − m`) and a single `VERDICT:` line that names the leader
by label, reports a tie when two claims share the top margin, and refuses to name a leader
when nothing is grounded or no claim is net-supported; the narration prompt makes that line
binding. Ungrounded claims are printed as *ungrounded* with no tally and excluded from the
ranking — never as `0%`, which reads as refuted.
Without the labels the narrator has no way to know which claim is "claim 2" on screen and will
invent an ordinal, which is how a card headed by C1 once got prose declaring C2 the winner.

**Narration goes stale the moment the analyst overrides a stance.** The prose is generated
once; the card recounts live. `updateResult` snapshots the `verdictSignature`
of the payload the model was given into `WorkspaceResult.narrationSignature` when the stream
finishes, and `ResultNode` marks the text stale as soon as the current payload's signature
diverges — the figures stay authoritative, the reading is flagged as written earlier.

There is no adversarial query prefix. Counter-evidence is found by similarity and separated
by the stance classifier — the best counterargument is the one that invokes the same aspects
with the opposite stance, so a "counter-argument…" prefix mostly perturbs the query vector
rather than steering retrieval.

---

## Operation reference

Each operation accepts a **selection** (brush-selected substrate nodes or workspace pills) and,
where marked, a free-text **hint** for directional control. `evidence`, `weigh`, and `impact` take
analyst-authored claim or evidence text instead of a corpus selection (see "Hypothesis operations"
above and `docs/scenarios.md`).

| Operation     | Input                                       | Output                                                                    |
| ------------- | ------------------------------------------- | ------------------------------------------------------------------------- |
| **summarize** | Argument selection                          | Coherent narrative across claims, grounds, warrants                       |
| **trace**     | Argument selection                          | Annotated inference chain; linchpin components                            |
| **compare**   | Two or more argument selections             | Structural alignment; warrant conflicts; overlapping grounds              |
| **gap**       | Argument selection                          | Missing components; implicit premises; rebuttal coverage                  |
| **stability** | Argument selection                          | Structural robustness; which components are load-bearing                  |
| **weakness**  | Argument selection                          | One ranked vulnerability list fusing gap, fragility, and counter-evidence |
| **rebuttal**  | Argument selection (+ hint)                 | Counter-arguments at claim, grounds, or warrant level                     |
| **claim**     | Evidence selection (grounds) (+ hint)       | Candidate claims + supporting warrant hypotheses                          |
| **complete**  | Argument selection + detected gaps (+ hint) | Candidate backing, qualifiers, or warrants                                |

**trace.** Reconstructs the inference chain from grounds through warrant to claim. Identifies
_linchpins_ — components whose removal collapses the chain — and surfaces how backing supports
warrant authority. Grounded in Peldszus & Stede's (2013) support/attack relations and Walton et
al.'s inference scheme taxonomy.

**compare.** Aligns argument selections structurally, highlighting shared grounds used to reach
divergent claims, conflicting warrants for the same evidence, and analogical warrant reuse across
documents.

**gap.** Detects structurally absent or implicit argument components: missing backing, absent
qualifiers, unchallenged warrants, and suppressed premises (enthymemes). Grounded in Toulmin's
observation that backing and rebuttals are frequently omitted, and in recent enthymeme
reconstruction work (Lawrence & Reed, 2023). Purely structural detection over the graph.

**stability.** A purely structural robustness check (`structural_robustness`): each argument is
graded _supported_, _thin_, or _exposed_ by which Toulmin roles are load-bearing — a missing
warrant, a single ground, an unbacked warrant, or an unaddressed rebuttal. No numbers, no
counterfactual scoring; the grade names the components an argument leans on.

**weakness.** A composite "where is this weakest?" view that fuses structural gaps, fragile
(exposed/thin) arguments, and corpus counter-evidence into one category-ranked list. Each
vulnerability carries the next move — complete the gap, inspect the load-bearing component, or
pull the counter-evidence onto the canvas.

**rebuttal.** Generates counter-arguments at three attack levels: _claim-level_ (deny the
conclusion), _grounds-level_ (contest the evidence), and _warrant-level_ (challenge the
inferential bridge). Runs an adversarial corpus search first so generated attacks are grounded in
counterevidence that actually exists. Grounded in Habernal et al.'s rebuttal typology and Schiller
et al.'s (2021) argument undermining framework.

**claim.** Given a selection of evidence nodes (grounds), derives candidate claims and the
warrants that would connect them — inverting the normal extraction pipeline to discover _what
could be argued_ from available evidence.

**complete.** For arguments with detected gaps, synthesises candidate components, one per gap: a
missing warrant yields the general rule that licenses the inference; missing backing yields what
would support the warrant's authority; an unaddressed rebuttal yields a qualifier that scopes the
claim to accommodate it.

`summarize` and `complete` currently have no trigger in the workspace UI (see
`docs/workbench.md`); their backends and cards exist and can be wired up when a use case needs
them.

**inquire.** Answers a free-text question grounded in the corpus (`run_inquiry` in
`operations.py`), triggered by the command bar's `ask` directive. It pools the analyst's current
selection, or a semantic search over the question when nothing is selected (`_INQUIRE_POOL` cap), builds a handle table over
the pool, and emits an `inquire` payload (`{question, sources[]}`) rendered by `InquireCard` as the
auditable grounding list. The analyst-persona narration (a longer-form nudge, `_INQUIRE_NUDGE`,
that permits numbered plans) streams the answer with the same handle citations as every other op —
`validate_handles` still strips anything invented. `inquire` is **not** a grammar operation and
writes no structure; it is a Query-shaped convenience read, deliberately outside the formal core
(`docs/formalism.md` §4 is unchanged). It is the one AI capability reached from the command bar
rather than a selection menu.

---

## Citations

The LLM cites components with stable handles — `[A1]` for a whole argument, `[A1.W]` for its
warrant, `[A1.G2]` for its second grounds — never raw UUIDs (`agents/handles.py`). A
`citation_map` event resolves each handle to its component node id, so citations in the narration
bind to exact scatterplot nodes and are hover-linked both ways. `validate_handles` drops any
handle the model invents.

**Citation-map keys are BARE handles** (`"A1.W"`, no brackets) — that is what the backend emits
and what `WorkspaceCanvas` stores. Narration/brief text carries bracketed `[A1.W]`, so every
lookup must strip the brackets (the `HANDLE_RE` capture group). Keying or looking up with
brackets silently strips all citations from narration and export — this bug shipped once because
the tests encoded the wrong (bracketed) contract.

**Every rendered handle is a live link.** Narration handles render as `CiteBadge`
(`ResultNode.tsx`); handles and argument references inside cards render as `HandleChip`
(`cards/primitives.tsx`, argument-id → tag via `cards/citations.ts::argumentTags` from the
result's `citationMap`): hover locates the component/argument in the substrate, click selects and
opens the detail drawer. Raw UUIDs (or dead mono-text handles) must never appear in the UI.

---

## LLM output parsing

**Array parsing must tolerate truncation** (`extract_json_array` in `agents/parsing.py`, used by
stance classification and all candidate generators). A small model that runs out of output tokens
emits an unterminated array; requiring a closing `]` made whole stance batches fall back to
`neutral`, which silently zeroed every support score — a wrong answer, not a visible failure.
`extract_json_array` falls back to incremental `raw_decode` salvage of the complete objects and
logs `json_array_truncated`; stance rationales are capped at 12 words to keep responses inside
the budget. Any prompt addition goes in the **user** turn — appending to the system prompt
displaces the "Output ONLY a JSON array" contract from its final position and small models start
rambling.

The three generators emit typed proposals (`kind` + `links`) validated by `validate_proposal`
(the grammar) before streaming; violating candidates are dropped and logged. Their payloads render
as cards: `SummaryCard`, `GenerateCard` (claim), `RebuttalCard`, `CompleteCard`, `WeaknessCard` —
see "Operation reference" above for what each operation computes and `docs/workbench.md` for how
cards behave on the canvas.

---

## Models

| Setting                  | Role                                               |
| ------------------------ | -------------------------------------------------- |
| `openai_model`           | narration, stance classification, claim generation |
| `openai_embedding_model` | semantic search (Qdrant)                           |

All calls go through a singleton `AsyncOpenAI`-compatible client configured from settings.
The provider is swappable: Ollama or vLLM locally, hosted OpenAI otherwise. When Langfuse keys
are configured, the client is transparently wrapped for tracing (`infrastructure/observability.py`).

### Runtime provider selection (two slots, chat only)

The analyst picks the model at runtime from the workbench, without restarting anything. There are
**two independent slots**, so extraction and analysis can run on different providers (local
extraction with an OpenAI workbench is the expected combination):

| Slot         | Governs                                      | UI                                          |
| ------------ | -------------------------------------------- | ------------------------------------------- |
| `extraction` | the ingestion pipeline in the Celery worker  | Sources panel header (`ModelControl`)       |
| `workbench`  | agent operations, narration, the command bar | canvas settings gear (`CanvasSettingsMenu`) |

Each slot is either `local` (analyst supplies endpoint + model name) or `openai` (analyst supplies
an API key, and optionally a model — blank means `openai_override_model`).
`PUT /api/v1/llm-session/{slot}` verifies the config before storing it,
`DELETE /api/v1/llm-session/{slot}` reverts one slot to the env default, `DELETE /api/v1/llm-session`
clears everything.

**Verification is two-step** (`_probe` in `services/llm_session.py`): a `models.retrieve`, then, if
that fails, a one-token chat completion. Neither alone is sufficient — an OpenAI project key
restricted to model *write* cannot read `/v1/models`, and some OpenAI-compatible servers do not
implement the endpoint at all, so listing failure must not be treated as rejection.

**Swapping is stateless except for the key.** Re-`PUT`ting an already-`openai` slot with a new
model and a blank `api_key` keeps the key already held (`to_config(request, held)`) — that is how
an analyst changes model without re-pasting. Switching the slot to `local` overwrites the config
and drops the key, so `local → openai` always demands the key again; the API never holds a
credential for a slot that is not using it. `SlotRequest` validation is stateless (endpoint + model
for local), and the "requires an API key" check lives in `apply_slot`, which 400s with
`service.MISSING_KEY`.

**Storage.** Both slots live in a single **in-process, TTL-bounded dict**
(`infrastructure/llm_session.py`) addressed by an opaque id in an httpOnly `SameSite=Strict`
cookie. Nothing is persisted; the key is never echoed back — status returns only `key_hint`
(`…7Yc2`). It is dropped on reset, on idle expiry (`llm_session_ttl_seconds`, sliding), on tab
close, and on process restart. `SlotConfig.__repr__` redacts the key so it cannot leak through a
traceback, and rejection logs record only the exception *type*.

**Chat only, always.** `get_chat_client(slot)` (`infrastructure/openai.py`) resolves per call:
a configured slot yields a per-(session, slot) client, otherwise the env client. `get_provider()`
resolves the model via `workbench_model()`. Embeddings — `services/search.py`,
`services/substrate.py`, and the worker's `get_embedding_client()` — deliberately never follow a
slot, because Qdrant is provisioned at `qdrant_embedding_dim` against `nomic-embed-text` and
OpenAI's 1536-dim embeddings would be incompatible with the stored corpus vectors. In the worker
this is why `get_embedding_client()` owns the env singleton and `get_llm_backend(session_id)` is the
override-aware one — the old delegation ran the other way round and would have dragged embeddings
along.

**Request shaping follows the model, not the env.** `sampling_params`
(`llm/openai_provider.py`) drops `temperature`/`max_tokens` for reasoning models
(`groundwork_shared.llm.is_reasoning_model` — `o1`/`o3`/`o4`/`gpt-5`), which reject them with a
400. Both `complete_with_tools` and `stream_text` go through it, so an analyst can name a
reasoning model in either slot without every agent op failing.

**Gotcha:** the active session id rides a `ContextVar` bound by the `bind_llm_session` dependency
registered app-wide in `main.py` — *not* a `BaseHTTPMiddleware`, which runs the downstream app in a
separate task where the contextvar would not reach the endpoint. Because the dependency runs in the
endpoint's own context, `StreamingResponse` captures it when anyio spawns `stream_response`, so the
SSE generators see the override for the whole stream.

### Reaching the worker without putting the key on disk

Extraction runs in Celery, and Celery task args are serialized into **Redis, which persists to
disk** — so the key itself must never be an argument. `trigger_pipeline` passes only the **opaque
session id** to `run_pipeline`, which threads it through the six LLM stages (extract, verify,
ground, cluster, communities, relate). Each stage calls `get_llm_backend(session_id)` +
`extraction_config(session_id)`; the latter returns a `PipelineConfig` copy with `model` and
`reasoning_model` swapped, leaving `embedding_model` alone.

**`LlmBackend` carries the provider alongside the client**, and that is what
`structured_completion` branches on: `local` takes the required-but-nullable
`_guided_structured` path (see the local-structured-output gotcha above), `openai` takes
`beta.chat.completions.parse`. It must **never** be read off `OPENAI_BASE_URL` — the env says what
the *server* was started with, not what the analyst chose, so an env-based check ran guided JSON
against OpenAI and strict parsing against Ollama the moment anyone swapped a slot.

`credentials.resolve()` redeems the id against
`GET /api/v1/internal/llm-credentials/{slot}` on the internal compose network, presenting
`WORKER_INTERNAL_SECRET`, and caches the result in worker process memory **for 30 s** — the cache
must be time-bounded, because the session id survives a reconfigure, so a permanent cache pinned
the worker to whichever provider was configured first. A failed redemption falls back to the last
known credentials for that session before the env, so an API blip mid-run cannot silently switch
providers. Clients are keyed by `(base_url, api_key)`, not by session, so swapping back reuses the
original client. The endpoint is
`include_in_schema=False`, compares the secret with `secrets.compare_digest`, and returns a bare
**404** for a wrong or missing secret — and also when `worker_internal_secret` is unset, so a
misconfigured deployment fails closed rather than open. nginx additionally hard-denies
`/api/v1/internal/` so the route is unreachable from outside the compose network. If redemption
fails for any reason the worker falls back to the env config rather than the run dying.
