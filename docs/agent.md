# Agent

The agent runs one named operation at a time over what the analyst selected or wrote. There is no
chat. Each operation computes a structured result first and then asks the model to explain it.

The code is in `apps/api/groundwork/agents`.

## One request

```
POST /api/v1/corpora/{corpus_id}/agent
```

| Field | Meaning |
| --- | --- |
| `operation` | The operation to run. Required. |
| `query` | The label shown for the run. Required. |
| `selected_argument_ids` | The selected arguments |
| `authored_claims` | Claims or notes the analyst wrote |
| `semantic_groups` | The analyst's themes |
| `hint` | Free text that steers the operation, or the question for `inquire` |
| `use_case` | `intelligence`, `science`, or `policy` |

`run_turn` in `runtime.py` handles the request in four steps.

1. Look up the operation in the registry.
2. Run its function and stream each step while it works.
3. Send the result, which the canvas shows as a card.
4. Stream a short explanation that cites components.

If the browser closes the stream, the work stops.

## Events

The response is a stream of server-sent events.

| Event | Data |
| --- | --- |
| `reasoning` | One finished step in plain text |
| `progress` | `done` and `total` for work that takes a while |
| `citation_map` | The handles the explanation may cite, and the component behind each one |
| `operation.result` | The structured result |
| `message.delta` | The next piece of the explanation |
| `message.reset` | The explanation starts over, so the text so far is dropped |
| `error` | A message the analyst can read |
| `agent.done` | The end of the run, with `complete` or `error` |

The names are defined once, in `EVENT_NAMES` in `domain/agent.py`.

## Operations

| Operation | Input | Result |
| --- | --- | --- |
| `evidence` | One written claim | Components that support or oppose it, with a count of each |
| `weigh` | Two or more written claims | The same evidence judged against every claim |
| `impact` | A written note | Corpus claims the note strengthens or weakens |
| `trace` | Arguments | The path from grounds to claim |
| `compare` | Two or more arguments | Their structure and shared reasoning side by side |
| `gap` | Arguments | Missing components |
| `stability` | Arguments | Which components each argument depends on |
| `weakness` | Arguments | Gaps, fragile arguments, and counter-evidence in one list |
| `rebuttal` | Arguments | Proposed rebuttals |
| `claim` | Arguments | Proposed claims |
| `complete` | Arguments | Proposed components for the gaps |
| `summarize` | Arguments | Themes in the selection |
| `inquire` | A question | A cited answer |

`summarize` and `complete` work but have no menu entry yet.

`gap`, `stability`, and the structural part of `weakness` use no model. They read the graph.

`rebuttal`, `claim`, and `complete` propose components. `validate_proposal` checks each proposal
against the grammar and drops the ones that do not fit. A proposal enters the canvas only when the
analyst adds it.

`inquire` returns text and writes nothing to the graph.

### Add an operation

1. Add the name to `OperationType` in `packages/shared`.
2. Write an async function that takes an `OperationContext` and returns an `OperationOutcome`. Put it
   in the module in `agents/operations` that fits.
3. Register the function and its persona in `OPERATIONS` in `agents/operations/__init__.py`.

The runtime needs no change. In the web app, add the payload type, a card, and an entry in
`lib/operations.ts`.

A persona only sets the tone of the explanation. There are three, named analyst, evaluator, and
generator.

## Finding and judging evidence

`evidence`, `weigh`, and `impact` share this path.

**Find.** `operations/retrieval.py` searches by meaning and by words and merges the two rankings. The
unit is a component, not a whole argument, so two parts of one argument can point in opposite
directions. Four rules shape the pool.

- Every document with a match gets at least one place, so one long document cannot hide the others.
- Each component type has a maximum, so claims cannot crowd out rebuttals.
- Components from the analyst's themes are always included.
- When claims are weighed, each claim gets an equal share of the search results.

Ties are broken by id, so the same search always returns the same pool.

**Judge.** `stance.py` asks the model whether each component supports, opposes, or has no bearing on
the claim. It sends eight components at a time and up to four batches at once. If the model skips a
component, it is asked again once. A component that is still not judged stays out of the count, and
the run says how many there were.

**Count.** The result is a count of supporting and opposing components. There is no score. The model
does return a confidence value, which only orders the evidence and is never shown. The browser counts
again after every edit, without calling the model.

## Citations

The model cites components with handles such as `[A1.W]`, the warrant of the first argument. Only
handles in `citation_map` become links. The keys in that map have no brackets, so remove the brackets
before looking one up.

When claims are weighed, each one has a fixed label such as `C1`. The context given to the model ends
with a `VERDICT` line that names the leading claim, reports a tie, or says that no claim leads. The
card and the text therefore agree. If the analyst then changes a judgment, the text is marked as
written earlier.

## Smaller model calls

| Route | Purpose |
| --- | --- |
| `POST /corpora/{id}/command` | Turns a line typed in the command bar into one action |
| `POST /draft` | Rewrites a rough note as a component of a given type |
| `POST /gist` | Describes a group of nodes in one line |

The command bar has four outcomes.

| Outcome | Effect |
| --- | --- |
| `gather` | Adds matching components to the canvas |
| `frame` | Writes up to three claims |
| `ask` | Runs `inquire` |
| `unclear` | Changes nothing and says what the bar can do |

`gather` searches the requested component types directly. A draft is shown next to the analyst's own
text and is used only if they accept it.

## When the model fails

A failed call is never reported as an empty result. During a run it becomes an `error` event. On the
other routes it becomes a 502 response with the cause, such as a server that cannot be reached or a
missing model. The canvas offers to run the operation again.

Small models sometimes stop in the middle of a list. `extract_json_array` keeps the complete items
and drops the rest.

## Choosing a model

There are two slots. `extraction` is used by the pipeline and `workbench` by everything in this
document. Each slot can use Claude, a local endpoint, or OpenAI, and can change while the system runs.
`LLM_PROVIDER` in `.env` sets the default.

Both apps call models through `ChatModel` in `groundwork_shared/llm`. It has one version for Claude
and one for every endpoint that follows the OpenAI API.

**Claude** runs the `claude` program on the computer that runs Groundwork, with its login and without
tools or personal settings. API keys in the environment are ignored, so calls count toward the plan.
A plan is for its owner's own use. A server for other people needs an API key or a local model. The
option is hidden when `claude` is not installed.

Claude's safeguards sometimes stop an answer, mostly on biomedical text. Claude Code then answers
again with an older model. The stream sends `message.reset`, and a step names both models. The
extraction report counts the answers of each model.

- Keys stay in the memory of the API process. They are forgotten on reset, when the tab closes, after
  a period without use, and on restart. The browser holds only a session cookie it cannot read.
- The worker never receives a key through the queue, because Redis writes to disk. It receives a
  session id and asks the API for the key over an internal route that needs
  `WORKER_INTERNAL_SECRET`.
- Embeddings always use the model from `.env`. Vectors from two models cannot be compared.
- Reasoning models receive no temperature, because they reject it. Claude Code has no such setting.
- The session is bound with a dependency, not a middleware. A middleware runs in another task, where
  the stream would not see it.

## Tracing

Set the Langfuse keys and run `make infra-observability` to record every model call.
