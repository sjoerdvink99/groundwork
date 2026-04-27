# Corpora

`graphs.dump` is every extracted argument graph in the project, tracked in git. Loading it takes
about a minute and needs no GPU. Extraction itself is GPU-bound, so it is run once on a heavy
machine and the result travels here as this one file.

The folder is empty right now: the structural-parse rewrite invalidated the previous dump, and the
three use-case graphs are being re-extracted.

## The workflow

Extraction and exploration are deliberately separate. The pipeline runs standalone — no API, no
Celery, no browser — so it can sit on a GPU box, and only the finished graph comes back.

### 1. On the GPU machine — extract

```bash
make infra
make db-migrate
make pipeline ARGS="data/immunology   --name 'Immunology'             --use-case science      --focus 'combination immunotherapy'"
make pipeline ARGS="data/intelligence --name 'Critical materials'     --use-case intelligence --focus 'supply chain exposure'"
make pipeline ARGS="data/policy       --name 'Post-quantum readiness' --use-case policy       --focus 'migration timelines'"
make pipeline ARGS="data/medical      --name 'Aspirin prevention'     --use-case science      --focus 'benefit versus bleeding risk'"
```

For an unattended overnight run, describe the corpora in a manifest instead:

```bash
cp corpora.example.toml corpora.toml     # edit it
make pipeline-batch MANIFEST=corpora.toml ARGS=--dry-run   # validate first
make pipeline-batch MANIFEST=corpora.toml
```

The manifest is validated up front — bad paths, empty folders, unknown `use_case`, duplicate names
all fail before any work starts, rather than three hours in. Each corpus then runs in its own
process, so one failure does not stop the rest; per-corpus logs land in `logs/`, and the batch ends
with a status table and a non-zero exit if anything failed. `--skip-existing` skips corpora that
already have arguments, which makes an interrupted run resumable.

`make pipeline` needs PostgreSQL, Qdrant and MinIO (`make infra`) plus an LLM endpoint in the
environment. Redis is optional — it carries live progress only, and the run completes without it.
Each run prints a per-stage progress bar and finishes with an extraction report (yield, quote
anchoring, warrant outcomes, table use, timings); the same figures are stored on the run row.

**Run them all into the same database.** `make corpus-save` captures every corpus present, so one
dump carries every graph. Interrupted or failed runs leave a corpus with documents but no
arguments, and those would travel in the dump too:

```bash
make corpus-list     # name, documents, arguments
make corpus-prune    # drop every corpus that produced no arguments
```

### 2. On the GPU machine — save

```bash
make corpus-save                        # every corpus in the database
make corpus-export CORPUS='Immunology'  # just one, leaving the rest behind
```

`corpus-export` stages the database into a temporary copy, drops every other corpus there, and
dumps that — so it is safe to run while another extraction is still going. The source database is
never modified.

Postgres only, a few hundred KB. Commit it, or copy it across by hand.

### 3. Here — load

```bash
make infra
make corpus-load
```

This **drops and recreates the local database**, so save anything you have first. It then restores
the graphs, rebuilds the other two stores from scratch — Qdrant vectors via
`backfill_component_vectors.py`, MinIO objects from `data/` via `restore_document_storage.py`,
keyed by `content_hash` — and runs `corpus-measure` to fill `documents.char_count`.

`data/<use-case>/` must hold the same source files, or the reader and the substrate will have
graphs with nothing to point back at.

## What is never committed

Qdrant snapshots and MinIO copies: tens of megabytes of binary, rewritten wholesale on every run,
and fully derivable from the dump plus `data/`. `corpus-load` rebuilds both.
