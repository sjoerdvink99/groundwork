# Corpora

`graphs.dump` holds the extracted example corpora.

| Corpus | Documents |
| --- | --- |
| Immunology | Six papers on engineered IL-2 |
| Legal | Six documents on *Holcombe v. United States*, the Sutherland Springs shooting case |

Load them with `make infra` and `make corpus-load`. This **replaces your local database**, so save
your own work first. No GPU is needed, but the embedding model must be available.

## Extract on one machine and use the result on another

Extraction needs a GPU to finish in reasonable time. It runs without the API, the worker, or a
browser, so you can run it elsewhere and copy one file back.

### 1. Extract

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

The manifest is checked before any work starts. Each corpus runs in its own process, so one failure
does not stop the others. Logs go to `logs/`. Add `--skip-existing` to resume after an interruption.

Each run ends with a report on yield, quotes, warrants, tables, and timing.

Run every corpus into the same database, because `make corpus-save` saves all of them. A failed run
leaves a corpus without arguments. Remove those before saving.

```bash
make corpus-list
make corpus-prune
```

### 2. Save

```bash
make corpus-save                        # every corpus in the database
make corpus-export CORPUS='Immunology'  # just one, leaving the rest behind
```

`corpus-export` works on a temporary copy, so your database does not change and other extractions can
keep running.

### 3. Load

```bash
make infra
make corpus-load
```

This restores the graphs and then rebuilds the vectors in Qdrant. If the source documents are in
`data/`, it also stores them in MinIO. The reader needs those files to show figures and repair the
text, and a new extraction needs them too. The load finishes without them.

## What stays out of git

Vectors and copies of source files are not committed. They are large and `make corpus-load` rebuilds
them.
