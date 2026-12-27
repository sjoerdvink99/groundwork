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

## 3. Start with one document

Unless the user already approved a run, show the document count, the model, and the exact command,
and wait for a yes. A paper takes 100 to 200 model calls and about four minutes with Claude. Calls
count toward the user's plan limits, and a run that stops halfway cannot resume.

When the focus, the document type, or a prompt is new, first run one short document from a folder of
its own. Name it so that nobody confuses it with a finished corpus, for example
`Immunology sample (Claude, run 1)`. Every run creates a new corpus and leaves the others unchanged.
Continue with the full folder when the sample passes step 5.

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
| Ungrounded grounds | Close to none | Read them against the source. Damaged PDF symbols are a common cause |
| Modified or rejected warrants | Under a quarter | Compare the new text with the original. The check may be rewriting good warrants |
| Models that answered | One | Claude's safeguards moved some calls to an older model. Report the counts |

Numbers miss most problems, so read the arguments too. Read all of them for a sample and at least
five for a full corpus. The app shows them under the document count in the navbar. With `make dev`
running, `GET /api/v1/corpora/{id}/views/argument-graph` and `GET /api/v1/documents/{id}/reader`
return them as JSON. Look for these faults.

| Component | Fault |
| --- | --- |
| Claim | Joins several assertions, comments on the text instead of its subject, or makes no sense without the document |
| Grounds | Say what was done, not what was found |
| Warrant | Repeats the findings, lists caveats, or takes more than one sentence |
| Qualifier | Is not the author's own wording for how sure they are |
| Rebuttal | Is an objection the author never states. None at all is fine when the text states no limits |

Then test whether the graph is useful. This needs at least two documents that disagree. Write two
competing claims an analyst would test, weigh them in the app, and check three things.

1. The strongest evidence on each side of the documents appears.
2. Relations connect documents where they truly agree or conflict. Read each one. No relations is
   correct for documents about different things.
3. The verdict shows what kind of evidence is on each side, and every piece leads to its passage.

Report the numbers, one strong example, and every fault you found. Do not call a corpus good on the
numbers alone.

## 6. Refine and repeat

Fix a fault that appears more than once where it starts, then run the same document again.

| Fault | Where to fix it |
| --- | --- |
| Wrong topic or missing arguments | `--focus`, then `--instructions` |
| Claims, grounds, qualifiers, rebuttals | `prompts/extraction.py`, and the domain examples in `prompts/use_cases.py` |
| Claims from tables | `prompts/tables.py` |
| Claims from figures | `prompts/figures.py` |
| Rewritten warrants | `prompts/verification.py` |

Write general rules, never rules about one paper. Change a prompt only with the user's approval,
because it affects every later corpus and the paper describes these prompts. Then run
`make test-worker`. Test the change on a second document of another kind, so that it does not only
fit the first one. Two runs on the same text differ a little, so judge the pattern and not one
argument.
