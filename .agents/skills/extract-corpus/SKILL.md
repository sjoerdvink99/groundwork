---
name: extract-corpus
description: Turns a folder of PDF, DOCX, TXT, or MD files into a Groundwork corpus of Toulmin arguments, then checks the quality of the result. Use when the user asks to extract, ingest, or import documents or a corpus into Groundwork, to rerun an extraction, or to review an extraction report.
---

# Extract a corpus

The pipeline does the extraction. Your job is to prepare a good run, start it, and judge the result.
Never write arguments into the database yourself, and never copy the pipeline's prompts. They live
in `apps/worker/groundwork_worker/prompts/`, which is their only source.

Run every command from the repository root.

## 1. Check the setup

1. `make infra` starts the databases, and `make db-migrate` updates the schema.
2. `.env` selects the model. `LLM_PROVIDER=claude` uses the Claude Code login on this computer.
   `local` uses `OPENAI_BASE_URL` and `OPENAI_MODEL`. `openai` needs an API key.
3. Embeddings always use `OPENAI_BASE_URL`, so Ollama must run with `nomic-embed-text` unless `.env`
   says otherwise.
4. `make corpus-list` shows the corpora that already exist. A second run with the same name creates
   a second corpus.

The pipeline tests both models before it creates anything.

## 2. Describe the corpus

Look at the folder and skim the opening of each document. Then settle these with the user.

| Option | Meaning |
| --- | --- |
| `--name` | Short corpus name, required |
| `--use-case` | `science`, `policy`, or `intelligence`. Selects domain examples |
| `--focus` | What the analyst wants to find out |
| `--domain`, `--role`, `--instructions` | Optional extra context |

The focus matters most. Name the question, the competing positions, and the evidence that would
decide between them. A topic alone is too weak.

- Weak focus: `IL-2 therapy`
- Strong focus: `Whether engineered IL-2 widens the therapeutic window, including receptor bias, toxicity, efficacy, and limits of clinical translation`

## 3. Ask before you start

A run makes hundreds to thousands of model calls. Six papers took about 1,100. With Claude they
count toward the user's plan limits. Show the document count, the model, and the exact command, and
wait for a yes. A run that stops halfway cannot resume, so suggest one document first when the
folder is large or the focus is new.

## 4. Run

```bash
make pipeline ARGS="<folder> --name '<name>' --use-case <use-case> --focus '<focus>'"
```

Run it in the background and follow the output. For several corpora, copy
`corpora.example.toml` to `corpora.toml`, validate it with
`make pipeline-batch MANIFEST=corpora.toml ARGS=--dry-run`, and run it without `ARGS`.

If a run fails, report the cause it prints. When the Claude usage limit is reached, wait for the
reset and start again. `make corpus-prune` deletes every corpus without arguments, so show the user
`make corpus-list` before running it.

## 5. Judge the result

The run ends with an extraction report. Check these in order.

| Signal | Healthy | When it is not |
| --- | --- | --- |
| Quotes that could not be located | Under 5% | The model paraphrases. Use a stronger model |
| Passages marked argumentative | Fits the genre. Papers and briefs argue, manuals do not | Check the document type and the parse |
| Ungrounded grounds | Close to none | Read those arguments against their source |
| Models that answered | One | Claude's safeguards moved some calls to an older model. Report the counts |
| Rejected warrants | A small share | Read a few before trusting the corpus |

Then read five arguments next to their passages in the app, under the document count in the
navbar. Report the numbers, one strong example, and every problem you found. Do not call a corpus
good on the numbers alone.
