# Ingestion Pipeline

The pipeline transforms raw documents into a structured Toulmin argument graph stored in PostgreSQL and Qdrant. It runs as a Celery chord — all per-document chains execute in parallel, then the corpus chain runs once after all documents complete — or fully in-process via the standalone `groundwork-pipeline` CLI (`make pipeline`), which needs no API or Celery.

```
Documents (parallel)
  parse → segment → extract → verify → ground → embed
                                                    ↓
                              Corpus (sequential)
    corefer → similarities → cluster → communities → relate → resolve_temporal → project → complete
```

The pipeline never asks the LLM for numeric confidence scores and never stores any. Quality signals are categorical or structural: `validation_status` on warrants, `is_grounded` on grounds, qualifier strength, backing provenance.

Two invariants hold end to end and are the foundation everything else rests on:

1. **Every block and segment indexes the document text exactly.** `text[char_start:char_end] == text` for every row. There is no fuzzy matching anywhere in the system.
2. **Every extracted component carries a verbatim quote anchored to those offsets**, except an inferred warrant, whose absent quote is itself the signal that it was never stated.

---

## Orchestration

`run_pipeline` dispatches a Celery chord. Each document gets its own chain; the corpus chain is the chord body and only starts after all document chains succeed. If any stage fails, the `fail_pipeline` errback marks the run `failed` with the exception message. Every Celery task is a thin wrapper around a plain async function (`extract_document`, `cluster_corpus`, …) — the CLI calls those functions directly via `pipeline.py`.

Task payloads carry **ids, never content**. Parse writes blocks to the database and returns a count; segment reads them back. Nothing large travels through Redis.

---

## Live progress

Every stage reports through the `StageReporter` protocol (`reporting.py`) that the CLI's `ConsoleReporter` renders as a bar + counter + eta + detail line. The Celery path uses the **same protocol**: `RedisReporter` (`progress.py`) publishes `stage_started` / `stage_advanced` / `stage_finished` to `pipeline:{run_id}:progress`, carrying `stage`, `done`, `total`, the per-item `detail`, the stage's `elapsed_ms`, and the `document_id` so events from documents running in parallel stay attributable. `GET /pipeline/{run_id}/stream` relays that channel as SSE and closes on `pipeline_done` / `error`.

`mark_stage` is the one place that moves the run forward: it writes `runs.stage` (and, for corpus stages, the milestone `progress`) and publishes `run_stage`. Advance events are throttled to 4/s — the final item of a stage always publishes.

Because stages are now concurrent, `advance` fires as each in-flight item **completes**, not in input order. The counter is exact; the detail line is whichever item finished last.

---

## Document Chain

### 1. Parse

Docling converts the file into a layout-aware `DoclingDocument`: reading order, section headings, tables with real row/column structure, captions, footnotes, page numbers and bounding boxes. `docling_parse.py` walks `iterate_items(with_groups=False)`, which already excludes running headers and footers, and emits one `ParsedBlock` per element.

This replaced a flat `pypdfium2` text dump. That dump interleaved multi-column layouts (splicing sentences across the gutter), flattened tables into unassociated number soup, and injected page furniture mid-sentence — so the extractor was frequently given text that was never written, and returned well-formed arguments over it.

Blocks are persisted to `document_blocks` with `ordinal`, `kind`, `text`, `section_path`, `page_no`, `bbox`, `char_start`, `char_end`, and `table_data`. The concatenation of block texts in reading order **is** the canonical document text; it is not stored separately, because blocks are the ledger and a second copy is a second source of truth.

- **Tables** serialize to markdown, capped at `MAX_TABLE_ROWS` by eliding middle rows (header + head + tail + a marker) and setting `truncated`.
- **Captions** attach by adjacency: a neighbouring `caption` block, or an immediately preceding heading matching `^(table|figure|exhibit|…)`.
- **Footnotes** attach in two ways, because both layouts occur: the run immediately following a table is consumed as its own, and a bounded document-wide note apparatus is attached to every table. USGS commodity bulletins collect all notes on the last page, and the legend (`e Estimated. E Net exporter. NA Not available.`) is what makes `2024 e` readable in a table two pages earlier.
- **Pictures** are kept as blocks only when they have a caption, and serve as surrounding context. They never become segments: a caption is not readable evidence, and treating one as grounds only invites the model to invent what the figure shows.

Parse also backfills `documents.year`, because **every downstream temporal stage is a silent no-op without it**. Resolution is deterministic (no LLM, so runs are reproducible) and tries, in order: a report identifier in the filename (`gao-24-107176` → 2024), an embedded four-digit year in the filename, the same two patterns over the first 3000 characters, and finally the PDF `CreationDate`. Metadata is last because re-downloaded files carry the download date. That cheap metadata path lives in `groundwork_shared.measure` — separate from structural parsing, because the API runs it at upload time where a layout model would be far too slow.

### 2. Segment

`segment_blocks` accumulates blocks into argument-sized segments and persists them to `segments`.

- Section headings bound segments; a segment never crosses one. `section_path` travels with the segment into the extraction prompt.
- Boilerplate sections (`references`, `bibliography`, `acknowledgments`, `table of contents`, `abbreviations`, `about this report`, …) are skipped and **counted**, so a wrong filter is visible rather than silent.
- Tables become their own atomic segments and are never split.
- **Discourse markers bind rather than split.** A paragraph opening with `therefore`, `because`, `however` extends the current segment past the soft budget. The previous segmenter cut *before* the marker, which severed exactly the pairs Toulmin cares about: `therefore` separates a claim from grounds that just preceded it, `because` separates grounds from their claim, `however` separates a rebuttal from what it rebuts.
- A block larger than `MAX_SEGMENT_WORDS` splits at sentence boundaries, carrying one sentence of overlap so an argument straddling the cut survives intact on one side. The overlap is dropped when carrying it would breach the cap.
- A single unsplittable sentence (glossary runs, abbreviation lists) is cut at word boundaries as a last resort, so no segment ever exceeds the cap.
- Skipping any block ends the current segment, which keeps every segment a contiguous run of the canonical text. That is what makes invariant 1 hold.

### 3. Extract

One structured LLM call per prose segment, run `EXTRACT_CONCURRENCY` at a time.

The model first classifies the passage (`argumentative`, `descriptive`, `procedural`, `background`, `boilerplate`) and then returns **0..N arguments**, one per distinct claim. The classification forces the model to commit rather than satisfying the grammar with an empty list, and it yields a measured yield rate for the run report. Previously the schema allowed exactly one claim per segment and deduped by span, which capped recall structurally regardless of model quality.

**Quote anchoring.** Every component carries `text` (the analyst-facing restatement) *and* `quote` (a verbatim span). After the call, `quotes.locate` finds each quote in the segment under a normalising fold (whitespace collapsed, smart quotes, dashes, soft hyphens and ligatures folded), then trying an `…`-elided head/tail match, then a head/tail anchor match for long quotes. A located quote is stored with **absolute** `quote_start` / `quote_end` into the canonical text plus the `block_id` it fell in. An unlocatable quote is dropped and counted — never fabricated. An inferred warrant is exempt: its quote is `null` by definition.

This is what backs R5 / P2. The reader previously recovered highlights by fuzzy-searching the model's *paraphrase* against the passage, which silently failed or highlighted the wrong words.

Extractions are gated structurally: a too-short claim, or a claim that just echoes the whole segment, is skipped. Inferred warrants with thin reasoning traces are re-derived by a self-consistency pass (three **concurrent** samples, pick the word-overlap medoid). A thin trace no longer deletes the warrant — the previous code destroyed any warrant whose trace ran under eight words, which was precisely the case that most needed enhancement.

Local OpenAI-compatible backends (Ollama, vLLM) receive a **grammar schema whose keys are all required-but-nullable** — with a plain optional schema, small models satisfy the grammar with `{}` and extract nothing. Hosted OpenAI models use `beta.chat.completions.parse`.

### 3b. Tables as evidence

A table is **grounds with `grounds_type = tabular`** — not a new node kind. The grammar stays six Toulmin kinds plus `theme`, and the substrate renders a tabular grounds as the same square with a subtype facet. This is what keeps table support a pipeline change rather than a formalism change.

The node carries three layers: `text` is a one-sentence reading relative to the claim it supports; `quote` is the table markdown verbatim; `table_data` holds markdown, caption, footnotes, dimensions and the truncation flag. There is no figure equivalent — see *Parse* above.

Resolution runs in two paths (`tables.py`, no LLM):

- **Referenced.** Prose mentioning `Table 3` (or `the table below`, resolved to a table within two segments) links to that table. After the referencing segment's arguments are stored, one adjudication call per candidate claim asks whether the table bears on it and, if so, for a one-sentence reading; only then is a tabular grounds attached.
- **Unreferenced.** The table gets a **table-native extraction**: caption + markdown + notes + section path + the neighbouring prose blocks, under a table-specific prompt, producing a full argument in which the table is the grounds. This is what makes a USGS Mineral Commodity Summary — which is tables plus captions almost end to end — contribute at all.

Both prompts state the reading rules literally: report only what a cell states, never compute across cells, never infer a trend unless a header names time, resolve note markers before reading a value, and attach units and period to every figure.

### 4. Verify

Per warrant, run `VERIFY_CONCURRENCY` at a time: one call judges whether it validly bridges grounds to claim, returning `is_valid`, `reasoning`, an optional `refined_warrant`, and an optional expiry-year estimate.

- invalid without refinement → `validation_status = rejected`
- refined → original text preserved in `original_text`, text replaced, status `modified` (rebuttals targeting it move `no` → `partial`)
- otherwise → `confirmed`

A second call runs four critical questions (data adequacy, warrant validity, backing sufficiency, grounds–claim entailment); failures are appended to the reasoning trace and revise (or create) the argument's qualifier strength.

### 5. Ground

Per grounds statement, run `GROUND_CONCURRENCY` at a time: one call fact-checks it against the **block window** — the block its quote landed in plus `GROUND_CONTEXT_BLOCKS` either side. This replaced a window of neighbouring *arguments*, which checked a statement against whatever happened to be extracted nearby rather than against the source. Quantitative values must appear with the same value and direction. Stores `is_grounded` and the verbatim `supporting_passages`.

### 6. Embed

Embeds **every component of every kind** — claims, grounds, warrants (non-rejected), backings, qualifiers, rebuttals — in batch calls (`nomic-embed-text`, 768-dim by default) and upserts them into the single `groundwork_components` Qdrant collection. The payload carries `corpus_id`, `argument_id`, `component_id`, `component_type`, `document_id`, `publication_year`, validity dates, `word_count`, and the kind-specific facets.

One collection with a keyword index on `component_type` rather than one per kind: Qdrant partitions by payload filter inside the HNSW traversal, and separate collections are only warranted when vector configs differ.

---

## Corpus Chain

### 7. Corefer

Within each document, claim vectors above `COREFER_SIMILARITY_THRESHOLD` are adjudicated by one LLM call ("do A and B assert the same thing?"). On agreement the later argument is merged into the earlier: its grounds, backings, rebuttals and qualifiers move across, its claim's quote is appended to the survivor's `merged_quotes` so no provenance anchor is lost, the duplicate argument is deleted and its vectors are dropped from Qdrant.

A claim restated in the abstract, introduction, results and conclusion previously became four arguments with four independent tallies. Nothing merged within a document: `relate` is explicitly cross-document, `similarities` covers only warrants, and `cluster` groups without merging.

The prompt is deliberately strict about what counts as the *same* assertion — differing subject, direction, magnitude, period, modality or scope all mean different — because an over-eager merge destroys structure the analyst cannot recover.

This stage also resolves backings: a `source_ref` matching another corpus document's title or filename sets `source = corpus` and `source_document_id`, making the citation a real drawable link. The previous heuristic marked any backing with a reference `external` and any same-year one `same_doc`, and never assigned `corpus` at all.

### 8. Similarities

Scrolls all warrant vectors from Qdrant, L2-normalises, computes the full similarity matrix in one multiply. Pairs above `WARRANT_SIMILARITY_THRESHOLD` are upserted into `warrant_similarities` in canonical `(a < b)` order.

### 9. Cluster

Reduces claim vectors to `CLUSTER_UMAP_COMPONENTS` dimensions with UMAP (cosine, `random_state=42`), then clusters with HDBSCAN (`metric="euclidean"` — cosine is unsupported by hdbscan and euclidean is rank-equivalent on the unit sphere). **The reduction is what makes the stage work at all**: density clustering directly on the 768-dim embeddings labelled 73–81% of claims as noise at every `min_cluster_size`. Reducing first took a 127-claim corpus from 3 clusters / 78% noise to 8 clusters / 13% noise.

Labels are produced in **one** LLM call that sees every cluster's sample claims together, because the corpus-wide topic is common to all of them — labelling each cluster in isolation yields mutual synonyms that cannot serve as a navigation layer.

### 10. Communities

Builds warrant communities over the similarity graph, weighting cross-document relation edges, and stores LLM-written community summaries.

### 11. Relate

Candidate claim pairs from different documents with vector similarity above `RELATE_SIMILARITY_THRESHOLD` (calibrated to 0.8 — nomic-embed-text has a high similarity floor, so the old 0.4 admitted 99.3% of all cross-document pairs) are classified as `support`, `replication`, `attack`, or `refinement`. Classifications passing `RELATE_CONFIDENCE_THRESHOLD` are written to `cross_doc_relations`, capped at `RELATE_MAX_PAIRS`.

### 12. Resolve temporal

When a newer source attacks or refines an older argument, the older argument's warrants receive a `valid_until` defeat date derived from the newer document's publication date.

### 13. Project

Computes per-space 2-D UMAP projections (claims, evidence, warrants, qualifiers/rebuttals) and stores normalized coordinates on each component row. Spaces with fewer than four points yield null coordinates.

### 14. Complete

Folds `run_metrics` into `pipeline_runs.metrics`, marks the run `completed`, and publishes `pipeline_done`.

---

## Run metrics

Every stage records counters through `RunMetrics`, which accumulates in memory and flushes to the `run_metrics` table with an atomic `INSERT … ON CONFLICT DO UPDATE SET value = value + excluded.value`. That makes counts correct across the parallel Celery processes without a shared in-memory accumulator and **without depending on Redis**, so the standalone CLI reports the same numbers. `complete` folds the flat dotted keys into nested JSON on the run row and clears the counters.

Recorded: `blocks` (total, tables, skipped boilerplate, skipped short) · `segments` (total, evidence) · `passages` (by classified kind — the measured yield) · `arguments` · `grounds` (by type, grounded/ungrounded) · `warrants` (by validation status and extraction method, enhanced) · `quotes` (located, unlocatable) · `tables` (referenced, attached grounds, native arguments) · `claims.merged` · `backings.resolved_to_corpus` · `llm` (calls and failures per stage) · `stage_ms`.

`make pipeline` prints the report; the run row exposes it to the UI. This is what makes an extraction judgeable rather than a matter of impression — and it is the source for the pipeline-quality figures in the paper.

---

## Configuration

| Variable                        | Default            | Used in                                  |
| ------------------------------- | ------------------ | ---------------------------------------- |
| `OPENAI_MODEL`                  | `llama3.1:8b`      | extract, verify, ground, cluster, relate |
| `OPENAI_REASONING_MODEL`        | `llama3.1:8b`      | implicit-warrant enhancement             |
| `OPENAI_EMBEDDING_MODEL`        | `nomic-embed-text` | embed, relate                            |
| `DOCLING_ARTIFACTS_PATH`        | unset              | parse (baked model cache in the image)   |
| `EXTRACT_CONCURRENCY`           | `6`                | extract, tables, corefer                 |
| `VERIFY_CONCURRENCY`            | `6`                | verify                                   |
| `GROUND_CONCURRENCY`            | `6`                | ground                                   |
| `MAX_ARGUMENTS_PER_SEGMENT`     | `3`                | extract                                  |
| `GROUND_CONTEXT_BLOCKS`         | `2`                | ground                                   |
| `COREFER_SIMILARITY_THRESHOLD`  | `0.9`              | corefer                                  |
| `COREFER_MAX_PAIRS`             | `400`              | corefer                                  |
| `WARRANT_SIMILARITY_THRESHOLD`  | `0.75`             | similarities                             |
| `RELATE_SIMILARITY_THRESHOLD`   | `0.8`              | relate                                   |
| `RELATE_CONFIDENCE_THRESHOLD`   | `0.6`              | relate                                   |
| `HDBSCAN_MIN_CLUSTER_SIZE`      | `4`                | cluster                                  |
| `CLUSTER_UMAP_COMPONENTS`       | `10`               | cluster                                  |
| `RELATE_CONCURRENCY`            | `10`               | relate                                   |
| `RELATE_MAX_PAIRS`              | `600`              | relate                                   |
| `COMMUNITY_MIN_SIZE`            | `3`                | communities                              |

`OPENAI_MODEL` / `OPENAI_REASONING_MODEL` are the **defaults**, not the last word: when the analyst has configured the `extraction` slot, `extraction_config(session_id)` returns a `PipelineConfig` copy with both swapped. `OPENAI_EMBEDDING_MODEL` is never swapped — corpus vectors are fixed at `QDRANT_EMBEDDING_DIM`.

---

## Cost estimates

`documents.char_count` is written at **upload** — `DocumentService.upload` holds the bytes, so it runs `groundwork_shared.measure.measure_document` in a thread. That path is deliberately cheap (pypdfium2 text length, no layout model); the `parse` stage overwrites it with the real figure from the block model.

Documents that predate the column read `0` and are reported as `unmeasured_documents` rather than silently skewing the estimate. `make corpus-measure` fills the gap; `make corpus-load` runs it automatically.

`GET /corpora/{id}/extraction-estimate` turns characters into a workload: → tokens → segments, then the per-stage call profile (one extract per segment, one call per table segment, two verify calls per argument, one ground call per grounds statement, plus cluster/communities/relate/corefer). The unknown is how many segments carry an argument, so the estimate is a **range** between `YIELD_LOW` and `YIELD_HIGH` rather than a single figure — and `passages.*` in the run metrics is the measurement that should eventually replace those constants. `PRICES` holds approximate list prices per million tokens; an unlisted model reports token counts with no cost. A `local` extraction slot reports no API cost.

The response also carries `costs` — a precomputed range for every priced model — plus `openai_default_model`, which is what lets the Sources-panel picker price the option you are *considering* with no round-trip.

---

## Error Handling

Every LLM and embedding call retries transient provider errors (`RateLimitError`, `APIConnectionError`, `APITimeoutError`, `InternalServerError`) with exponential backoff **inside `llm.py`** (`with_retries`, 4 attempts) — this is what protects the standalone CLI, which has no Celery around it; the Celery tasks additionally retry at task level. Embeddings batch 128 inputs per request. Database constraint violations and application errors fail immediately. A failed run sets `run.stage = "failed"` with the exception message and publishes an `error` event so a watching stream closes immediately.

Progress publishing is **best-effort**: it is telemetry, so a `RedisError` is swallowed and logged at debug. This keeps Redis optional for the standalone CLI and prevents a broker hiccup from mislabelling a successful extraction as failed. Metric flushes are best-effort for the same reason.

---

## Development gotchas

- **Concurrency writes nothing inside the gather.** `gather_bounded` returns results; the caller applies them to ORM objects and commits once. A stage that writes from inside concurrent tasks on a shared session will corrupt it.
- Never pass a JSON schema via `extra_body={"format": …}` — Ollama's `/v1` ignores it and returns prose. Use `response_format={"type": "json_schema", …}` (`llm.py`).
- **Transactions**: stages mutate ORM objects then `await session.commit()`. Do **not** wrap in `async with session.begin()` after any prior `execute` on that session — SQLAlchemy autobegins, so a nested `begin()` raises `InvalidRequestError`.
- **Idempotency**: parse and segment replace their rows for the document; extract dedupes on `(segment_id, claim_key)`; `cluster`/`communities` clear prior rows. Re-running a corpus is safe.
- New Celery task modules must be added to both `include` and `task_routes` in `app.py`.
- Docling downloads its layout and table models on first use. The worker image bakes them at build time into `DOCLING_ARTIFACTS_PATH` with `HF_HUB_OFFLINE=1`; OCR is disabled (`do_ocr = False`) because the corpora are digital PDFs and OCR is both slow and unnecessary.
- The standalone runner (`groundwork-pipeline`, `cli.py`, `make pipeline`) ingests a directory of `.pdf/.docx/.txt/.md`, creates a corpus, uploads to MinIO, and runs every stage in-process via `pipeline.py`. Needs `make infra` up and an LLM endpoint in env.
