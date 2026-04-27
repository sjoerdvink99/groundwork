# Groundwork: Analyst Scenarios & Design Requirements

_The workbench is where the analyst thinks. The substrate (scatterplots) is where the
corpus reveals its shape. The Toulmin structure is the shared language that lets the
human, the AI, and the data reason about the **same objects**. This document defines
what analysts come to Groundwork to do, and the requirements the workbench must meet to
serve them._

---

## Design principles

- **DP1 — Intent first.** The analyst states what they want to know; the system finds the
  right operation and the right evidence. The analyst should never have to know the name
  of an "operation" to get an answer.
- **DP2 — Everything is grounded.** Every verdict, score, and generated claim traces back
  to specific corpus components (by handle) that the analyst can inspect and challenge.
- **DP3 — The analyst stays in control.** The AI proposes; the analyst disposes. Stance,
  inclusion, and assessment are all overridable, and the numbers recompute live.
- **DP4 — One continuous loop.** Ask → see grounded result → drill into the substrate →
  refine → ask again. The analyst never leaves the main view or loses their working set.
- **DP5 — Legible under pressure.** A result must be readable at a glance (headline
  verdict) and on inspection (evidence, contributions, rationale). No dead ends, no raw
  UUIDs, no unexplained numbers.

---

## Scenarios

Each scenario names the **analyst goal**, the **trigger** (how they start), the **expected
system behaviour**, and the derived **design requirements (DR)**.

### S1 — Summarize a body of arguments
**Goal.** "Give me the gist of what these documents argue." An analyst facing a fresh or
large corpus needs an oriented overview before diving in.
**Trigger.** Selects a cluster / brushes a region of Claim Space, or asks in plain language.
**Behaviour.** Produce a structured synthesis: the dominant claims, the evidential base they
rest on, where the arguments agree and diverge — not an undifferentiated paragraph.
- **DR1.1** Summaries are structured (themes → claims → evidence), not a wall of prose.
- **DR1.2** Every claim in the summary is a citation handle the analyst can hover/click.

### S2 — Compare competing claims
**Goal.** Adjudicate mutually opposed hypotheses ("Iran has an active weapons program" vs.
"Iran does not") against the same evidence.
**Trigger.** Authors two or more competing claims (or promotes corpus claims to compete).
**Behaviour.** Weigh each claim over a **shared** evidence pool, rank by evidence tally
(supporting minus opposing), and expose which evidence is **diagnostic** — supports one while
opposing another.
- **DR2.1** Claims are weighed against one shared, transparent evidence pool.
- **DR2.2** Diagnostic / contested evidence is surfaced explicitly (Heuer's ACH).
- **DR2.3** The analyst can override any stance cell and see rankings recompute instantly.

### S3 — Generate claims a body of evidence supports
**Goal.** "Given these findings, what can I actually claim?" Bottom-up synthesis from
evidence to defensible assertions.
**Trigger.** Selects grounds/backing (or evidence notes) and asks for candidate claims.
**Behaviour.** Propose candidate claims, each **explicitly tied to the supporting evidence**
and to a warrant that licenses the inference, with a confidence/coverage indicator.
- **DR3.1** Generated claims are concrete, corpus-grounded, and individually citable.
- **DR3.2** Each candidate shows _why_ it follows (warrant) and _from what_ (grounds).
- **DR3.3** A candidate can be promoted to an authored claim in one click, then weighed.

### S4 — Validate / invalidate a claim
**Goal.** Decide whether to believe a specific assertion, and record that judgement.
**Trigger.** Authors a claim (or selects a corpus claim) and asks "does the corpus support
this?"
**Behaviour.** Marshal corroborating vs. contradicting evidence, return a support verdict,
and let the analyst commit a standing judgement (confirmed / questioned / rejected) that
persists and propagates to the brief.
- **DR4.1** A single claim yields a support gauge with corroborating and contradicting sides.
- **DR4.2** The analyst can record a durable verdict that survives across sessions and
  flows into the export.
- **DR4.3** Rejected/contradicted material is visually distinct everywhere it appears.

### S5 — Stability under evidence removal ("what if this weren't true?")
**Goal.** Test how robust a conclusion is to the loss of a piece of evidence — the classic
"what if the source is wrong?" move.
**Trigger.** On a weighed claim, sets an evidence item aside (or removes an internal
component of a single argument).
**Behaviour.** Re-tally the claim **live** with that evidence set aside, so the analyst sees
the `+n / −m` verdict move as they test each item.
- **DR5.1** Setting evidence aside recomputes the verdict without a round-trip to re-run.
- **DR5.2** The set-aside is reversible; the item's prior stance is retained.
- **DR5.3** No numeric strength or counterfactual score is shown — only the tally the removal
  produces.

### S6 — Find the weakest link
**Goal.** Locate where an argument (or a set) is most vulnerable, to attack or shore up.
**Trigger.** Selects an argument / claim and asks "where is this weakest?"
**Behaviour.** Combine structural gaps (missing warrant/backing, unaddressed rebuttals),
fragile arguments (structural robustness — those resting on a single load-bearing component),
and corpus counter-evidence into one ranked vulnerability view.
- **DR6.1** Weakness is presented as a single ranked list, not three separate operations.
- **DR6.2** Every weakness offers a next action (complete the gap, inspect the load-bearing
  component, pull the counter-evidence).

### S7 — Locate an idea in the corpus
**Goal.** "I have a claim in my head — where does it live in this corpus, and who agrees?"
**Trigger.** Types a claim or evidence note.
**Behaviour.** Project the text into the semantic substrate as a phantom, draw spokes to its
nearest neighbours, and offer to marshal evidence or trace impact from there.
- **DR7.1** Authored text is located in the substrate immediately (phantom + neighbours).
- **DR7.2** The workbench pill and its substrate phantom are hover-linked both ways.

### S8 — Trace evidence impact
**Goal.** "I just learned X. Which of the corpus's claims does that strengthen or weaken?"
**Trigger.** Authors an evidence note.
**Behaviour.** Classify how the note bears on nearby corpus claims and return a
strengthens/weakens ledger.
- **DR8.1** New evidence yields a two-sided impact ledger over real corpus claims.
- **DR8.2** Impact recolours the substrate (stance lens) so the reach is visible spatially.

### S9 — Assemble and export a finding
**Goal.** Turn a session of reasoning into a defensible analyst brief.
**Trigger.** Has claims under test, evidence notes, findings, and assessments on the canvas.
**Behaviour.** Compile the working set into a brief — ranked claims with verdicts, evidence
tables, findings with resolved citations, assessed items — as Markdown / report / snapshot.
- **DR9.1** The brief is built from the actual working set, with citations resolved to
  footnotes.
- **DR9.2** Standing assessments and stances are reflected in the export.

---

## Traceability: scenario → operation → status

| Scenario | Primary operation(s)        | Substrate tie-in            | Status today |
| -------- | --------------------------- | --------------------------- | ------------ |
| S1 Summarize        | `summarize`          | cluster labels              | Strong — `SummaryCard`, themes by topic cluster |
| S2 Compare claims   | `weigh` (ACH matrix) | phantoms + stance lens      | Strong |
| S3 Generate claims  | `claim`              | evidence space              | Strong — `GenerateCard` + "Test as claim" |
| S4 Validate         | `evidence` + assessments | stance lens             | Strong — verdict recorder on `EvidenceCard` |
| S5 Stability        | `weigh` set-aside / `stability` | stance lens         | Strong — fragility read + "Set aside (what-if)" |
| S6 Weakest link     | `weakness`           | —                           | Strong — one ranked `WeaknessCard`, next moves |
| S7 Locate idea      | phantom projection   | phantoms                    | Strong |
| S8 Trace impact     | `impact`             | stance lens                 | Strong |
| S9 Export           | brief builder        | —                           | Strong |

The refinement plan that closed the formerly weak rows lives in
`docs/workbench-refinement.md`; `rebuttal` and `complete` now generate promotable
candidates as well (see `docs/interaction-model.md` §9).
