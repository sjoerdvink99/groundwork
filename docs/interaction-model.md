# Groundwork Interaction Model

_The paper-facing account of what Groundwork is as an interactive system: one thesis, one
loop, a closed vocabulary of moves, and the invariants that make the moves compose. Derived
from the implemented system (verified against `agents/operations.py`, `agents/hypothesis.py`,
`workspace-store.ts`, `WorkspaceCanvas.tsx`, `docs/agent.md`,
`docs/scenarios.md`) — every mechanism named here exists in code (§9 records the fixes that
made that true)._

---

## 1. Thesis

Human–AI analysis today is conducted in free text: the human prompts, the model replies in
prose, and every judgement the model makes is buried in that prose where it can be neither
verified nor revised. Groundwork replaces the textual channel with a **shared formal
representation** — the Toulmin argument graph. Both parties read and write the same typed
objects: claims, grounds, warrants, backing, qualifiers, rebuttals; stances between them;
themes over them. The human speaks by authoring, organizing, linking, and overriding
structure. The AI speaks by proposing structure — extracted components, stance judgements,
candidate claims, vulnerabilities — every piece cited back to source text.

Between the two sits a **transparent calculus**: the stance layer records how each piece of
evidence bears on each claim, and a claim's verdict is a deterministic **tally** of its
supporting vs. opposing evidence — no aggregated score, no hidden weighting. This yields the
system's defining property:

> **The LLM proposes; the calculus disposes; the analyst edits the structure, never the
> prompt.** Because judgements are computed from structure rather than emitted as prose, a
> human edit — overriding a stance, setting evidence aside, drawing a link — recomputes the
> verdict instantly, with no LLM in the loop and no possibility of the model quietly
> "changing its mind" about anything else.

There is deliberately **no chat surface and no free-text channel to the model**. The only
natural-language inputs are the analyst's own claims, evidence notes, and theme
interpretations — and each of those immediately _becomes_ structure that participates in
retrieval, stance classification, and the tally. The conversation is the graph.

---

## 2. The reasoning loop

One loop, six phases. Phases 1–2 are Pirolli & Card's foraging loop; 3–6 are the
sensemaking loop; the retest mechanism (§2.6) closes it. Navigation across levels (§4,
invariant I4) is available inside every phase.

```
        ┌────────────────────────────────────────────────────────┐
        │                                                        │
        ▼                                                        │
  1 FRAME ──► 2 SURVEY & ORGANIZE ──► 3 COMMIT ──► 4 GROUND ──► 5 CONTEST
                      ▲                                │             │
                      │        "themes changed" retest │             ▼
                      └────────────────────────────────┴──────── 6 RECORD ──► brief
```

### 2.1 Frame — tell the system what matters

The analyst sets the corpus context (use case, role, domain) and an **extraction focus**
("what matters to you"), injected into the extraction prompt. Extraction is therefore
_inquiry-relative_ from the first token: the same documents yield different argument graphs
for different questions. Re-framing offers re-extraction.
_Mechanisms: `ExtractionFocusDialog`, `CorpusContext.extraction_focus`, Analysis Context
sheet, pipeline re-run._

### 2.2 Survey & Organize — see the corpus's shape, impose your own

The substrate (2×2 semantic scatterplots: Claim / Evidence / Warrant / Qualifier & Rebuttal
spaces) shows the extracted graph spatially, labelled by topic cluster at low zoom and by
per-node gists at high zoom. The analyst forages: keyword search, brushing, hover-linked
source passages, the argument-detail drawer.

Organization is the first _authored_ structure: brushing a region and grouping it creates a
**theme** — a named, interpretable region of the corpus. Themes are reasoning objects, not
selections: they carry a free-text interpretation, can be dropped on the canvas as pills,
linked to claims, and — critically — **ride along on every subsequent AI request**, where
they bias retrieval and tag candidates during stance classification. The analyst's reading
of the corpus becomes machine-readable signal, and its influence is always displayed
(reasoning trace, `ThemeStrip`, per-row theme chips).
_Mechanisms: projection panels, `SemanticGroup`, `ThemeContextMenu`, `ThemePill`,
`AgentRequest.semantic_groups`, `_organization_block` / `_tagged_candidates`,
`_theme_contributions`._

### 2.3 Commit — externalize hypotheses as structure

The analyst puts their own thinking on the board as typed components:

- **Claims** from the claim bar (the single entry point for hypotheses; Heuer's ACH — keep
  typing to add competitors).
- **Evidence notes** for out-of-corpus knowledge ("I just learned X").
- **Warrants / qualifiers / rebuttals** to hand-build argument structure.
- **Promotions**: a corpus claim ("Test as claim"), a generated candidate
  (`GenerateCard` → "Test as claim"), or a theme ("Summarize into a claim") — so
  data-defined, AI-proposed, and human-defined hypotheses all become the same kind of
  object and compete on equal footing.

### 2.4 Ground — the AI answers in structure

Committing a claim (or invoking the operation) grounds it against the corpus:
theme-boosted hybrid retrieval builds a pool of **Toulmin components** — grounds, backing,
rebuttals and claims, quota'd so no one role crowds out the others — an LLM classifies each
component's stance toward the claim, and the claim's verdict is a **tally** of supporting vs.
opposing components. Because the unit is the component rather than the argument, the evidence
an analyst compares is the evidence itself, not the neighbouring claims that happen to contain
it. The result **materializes as structure**: an evidence chain laid out on the canvas with
stance edges, a result card (support summary / ACH matrix / impact ledger), and a **stance
lens** recoloring the entire substrate by evidential role. Competing claims share one evidence
pool and a diagnosticity-sorted evidence × hypothesis matrix.
_Mechanisms: `run_hypothesis_operation`, `_retrieve_evidence`, `component_search`, `classify_stances`,
`_score_hypothesis`, `materializeChain` / `buildChainInputs`, `EvidenceCard` /
`WeighCard` / `WeighMatrix` / `ImpactCard`, `lens-store`._

### 2.5 Contest — both parties challenge, consequences are live

This is the negotiation phase, and it is symmetric:

- **The analyst contests the AI**: click any stance cell to override it; set an item aside
  ("what if this weren't true?"); remove a pill from the chain; draw an authored link that
  overrides the classified stance; delete a link to revert. Every one of these routes
  through a **pure re-tally** — the `+n / −m` verdict, cards, stance edges, and the substrate
  lens all move together, instantly, with no LLM call.
- **The AI contests the analyst**: evaluate operations probe the structure — `gap` (missing
  warrants/backing, unaddressed rebuttals), `stability` (structural robustness: which
  components are load-bearing), `weakness` (one ranked list fusing gaps, fragile arguments,
  and corpus counter-evidence, each row carrying its next move), `rebuttal` (adversarial
  retrieval and counter-argument proposals).

_Mechanisms: `POST /hypothesis/reweigh` (`reweigh` in `agents/hypothesis.py` — no LLM),
`useChainSync` / `applyCuration`, `LINK_STANCE`, `WeaknessCard`, set-aside neutral bucket._

### 2.6 Record & Report — judgements persist, the loop closes

The analyst records **verdicts** on claims (confirm / question / reject) and
**assessments** on components; both persist across sessions, mark the pills (shield glyph,
desaturated rejects), and flow into the export. The **brief** compiles the actual working
set — claims ranked by support with verdicts and stance tables, support trajectories
("rose from 40% to 70% as the chain was curated"), the themes that shaped retrieval,
evidence notes with traced impact, and findings with `[A1.W]` handles resolved to source
footnotes.

The loop closes structurally: every result records the `groupSignature` it was computed
under, so when the analyst reorganizes their themes, stale results surface a **"Themes
changed" retest chip** — reorganization (phase 2) demands re-grounding (phase 4), but never
silently triggers it.
_Mechanisms: verdict recorder on `EvidenceCard`, `assessments`, `buildBrief` /
`ExportMenu`, `groupSignature` + retest chip._

---

## 3. The move vocabulary

The complete interaction surface is **six human moves, four AI move families, and one
navigation act**. Everything in the UI is one of these; anything that isn't should be cut.

### Human moves (writes to the shared representation)

| Move         | Act                                                                     | Becomes signal via                                   |
| ------------ | ----------------------------------------------------------------------- | ---------------------------------------------------- |
| **Frame**    | Set use case, role, domain, extraction focus                            | Extraction prompt (`<analysis_context>`, focus)      |
| **Organize** | Brush → theme; name it; write an interpretation; link themes            | Retrieval boost + candidate tagging on every request |
| **Author**   | Claim, evidence note, warrant/qualifier/rebuttal; draw + relabel links  | Grounding input; authored links override stances     |
| **Curate**   | Override stance cell; set aside (what-if); add/remove chain evidence    | Pure re-tally — verdicts recompute live              |
| **Judge**    | Verdict on a claim; assessment on a component (confirm/question/reject) | Persistent state; visual marking; export             |
| **Compile**  | Export brief / report / snapshot                                        | Handles → source footnotes                           |

### AI moves (proposals over the shared representation — cited, never auto-committed)

| Operations                    | Direction w.r.t. structure                   |
| ----------------------------- | -------------------------------------------- |
| pipeline: parse → … → project | text → structure (inquiry-relative)          |
| summarize · trace · compare   | structure → description                      |
| gap · stability · weakness    | structure → judgement (structural)           |
| evidence · weigh · impact     | _analyst_ structure ↔ _corpus_ structure     |
| claim · rebuttal · complete   | structure → candidate structure (promotable) |

Two directions of reasoning, matching Klein's data-frame theory: **bottom-up** moves
(summarize, trace, compare, gap, stability, weakness, claim) elaborate a frame from the data;
**top-down** moves (evidence, weigh, impact, rebuttal, complete) test and repair the analyst's
frame against the data. The Toulmin graph is the frame.

### Navigation (reads — available inside every move)

One act at four altitudes, hover-linked in both directions everywhere: **corpus**
(substrate clusters, theme hulls, stance lens) ↔ **argument** (pills, collapsed-argument
glyphs, edges) ↔ **component** (detail drawer, citation badges `[A1.W]`) ↔ **source** (reader with
span-aligned highlights). Semantic zoom keeps each altitude legible; citation badges make
every AI utterance a navigable link into this hierarchy rather than a reference to it.

### Canonical labels (use these verbatim in UI and paper)

`Marshal evidence` (evidence) · `Weigh claims` (weigh) · `Trace impact` (impact) ·
`Summarize` · `Trace inference` · `Compare` · `Detect gaps` · `Stability` ·
`Find weaknesses` · `Generate claims` · `Generate rebuttals` · `Complete argument` ·
`Test as claim` (promotion) · `Set aside` (what-if) · `Group as theme`.

---

## 4. Invariants

These five properties are what make eleven operations one system. Each is checkable
against the implementation and each is a claim the paper can defend:

- **I1 — Shared vocabulary.** Every AI output is expressed in the same typed objects the
  human authors (components, stances, themes, handles). There is no free-text channel to
  the model; the only NL inputs are authored components and interpretations, which
  immediately become structure.
- **I2 — Total provenance.** Every component traces to a source span (reader highlighting
  with fuzzy re-alignment); every AI statement cites handles that resolve to exact nodes;
  every verdict decomposes into per-item contributions.
- **I3 — Contestability without re-prompting.** Every verdict on screen is recomputable by
  re-tallying the current structure. Human overrides are first-class inputs to the tally,
  not suggestions to an LLM. (Corollary: no LLM-emitted score is ever shown, and no
  aggregated strength either; the one retained LLM number — stance confidence — only orders
  evidence within a column.)
- **I4 — No altitude is a dead end.** From any object at any level the analyst can reach
  the levels above and below it without losing their working set.
- **I5 — Consent and visibility of influence.** Nothing enters the analyst's structure
  without an explicit act (add, promote, accept), and every way the analyst has shaped AI
  behavior (focus, themes, overrides) is displayed on the results it shaped (reasoning
  trace, theme strips).

---

## 5. Design requirements

The paper elicits five requirements (**R1–R5**), grouped here by the thesis they serve; each
maps to mechanisms that all exist in the implementation. **R4** is the paper's most distinctive
requirement: it consolidates editable reasoning state, validation/correction, and — critically —
_live consequence_ (an analyst edit recomputes every verdict by re-tallying, with no
re-prompting), which is invariant I3 raised to a requirement.

**A. Move between levels of the corpus.**

- **R1 Explore document corpus using Toulmin model.** Users move between corpus-level
  patterns, argument-level structure, and source-level evidence without losing context —
  summarizing broad patterns, inspecting local arguments, and drilling into source passages.
  `[martin2026papertrail, pirolli2005sensemaking, suh2023sensecape, zhang1994representations,
hollan2000distributed]`

**B. Build and compare argument structure.**

- **R2 Curate claims and rebuttals relevant to arguments.** The system proposes candidate
  claims and rebuttals from selected evidence; the analyst explores alternatives and decides
  which enter the structure — every candidate grounded in cited evidence and entering only by
  explicit promotion. `[zhang2023visar, primer2009structured, bardach2023practical]`
- **R3 Compare multiple claims and evidence at once.** Competing claims are assessed side by
  side against one shared, transparent evidence pool; the evidence, assumptions, qualifiers,
  and rebuttals affecting each claim's support are comparable, and diagnostic evidence —
  supporting one claim while opposing another — is surfaced explicitly (Heuer's ACH).
  `[primer2009structured, alonso2016grade, bardach2023practical, heuer1999psychology]`

**C. Own the reasoning state, traced to source.**

- **R4 Test argument logic interactively.** Reasoning is a persistent, editable structure,
  not a transient model response: users add, remove, connect, relabel, and group components as
  understanding changes, and validate/reject/revise them — marking claims, evidence, and
  relations supported, contradicted, uncertain, irrelevant, or incorrect. Every such edit takes
  effect immediately in the recomputed tally, with no re-prompting, and its
  influence is displayed. (Thematic grouping is the supported aggregation; "merge/split" is not
  a separate operation.) `[amershi2019guidelines, heer2019agency, zhang2023visar,
kirsh1994epistemic, kirsh2010thinking, primer2009structured, buccinca2021trust,
sivaraman2023ignore, cheng2024relic, alonso2016grade]`
- **R5 Trace evidence back to source documents.** Every argument component links to its
  source context; users inspect not only the originating passage for any claim, grounds,
  warrant, qualifier, or rebuttal, but also the assumptions and inferential links that connect
  evidence to claims. `[primer2009structured, martin2026papertrail]`

### Traceability: requirement → mechanism

| Req | Primary mechanisms (all implemented)                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Substrate ↔ workspace ↔ reader hover-linking; semantic zoom; stance lens; phantom projection; substrate cluster/theme navigation                                                                          |
| R2  | `claim`/`rebuttal`/`complete` candidates with warrant + supporting handles; promotion via `GenerateCard` "Test as claim"                                                                                  |
| R3  | `weigh` over one shared pool; ACH matrix with diagnosticity ranking; contested-evidence handles; competing claims share a column                                                                          |
| R4  | Persistent workspace (pills, links, themes, results); assessments + verdict recorder; stance-cell override + set-aside; pure re-tally `reweigh`; chain curation → stance mutation; reasoning trace         |
| R5  | Source reader span highlighting; citation badges + `citation_map`; detail drawer; `trace` inference chain / linchpins; brief footnotes                                                                    |

---

## 6. Example session (paper walkthrough)

_Intelligence-analysis use case, matching the paper's §6.1. Corpus: five public assessments
of the rare-earth permanent-magnet supply chain — the USGS Mineral Commodity Summaries
(rare earths), two GAO reports, a RAND study, and a Department of Commerce NdFeB magnet
supply-chain report. Question: does rare-earth permanent-magnet supply constitute a serious
five-year vulnerability for critical U.S. capabilities — and which assumptions drive that
conclusion? The documents agree on China's dominance but disagree on severity and on which
mitigation strategies are feasible within five years._

**Frame.** The analyst creates the project, uploads the five documents, and sets the
extraction focus: _"five-year supply vulnerability, processing chokepoints, and the
feasibility of mitigation (stockpiles, substitution, allied capacity)."_ The pipeline
extracts the argument graph; the substrate lays it out in four semantic spaces.

**Survey & organize.** Claim Space shows three visible masses, labelled by topic:
_processing and separation capacity_, _mitigation feasibility_, _defense-system demand_.
Brushing the mitigation region, the analyst groups it as the theme **"Mitigation
optimism"** and writes the interpretation: _"these claims assume stockpiles and
substitution scale faster than the GAO timelines support."_ A second theme,
**"Processing chokepoint"**, collects arguments about separation and magnet-making
concentration. Hovering a dense point, she reads its source passage in the reader — the
claim's grounds highlighted inside the original GAO report.

**Commit.** In the claim bar she types **C1: "Rare-earth magnet supply is a serious
five-year vulnerability for critical U.S. capabilities."** A dashed phantom diamond
appears in Claim Space inside the processing cluster — her hypothesis, located in the
corpus's semantic landscape, with spokes to its nearest neighbors. Following ACH, she adds
the competitor **C2: "Stockpiles, substitution, and allied capacity make a five-year
disruption manageable."**

**Ground.** C1's chain materializes: five supporting and four opposing corpus claims drop
in as an evidence column with green/red stance edges; the result card reads **`+5 / −4`**,
and the reasoning trace shows the "Processing chokepoint" theme pulled in 6
candidates (5 support · 1 oppose) — her organization visibly shaped the retrieval.
**Weigh claims** puts C1 and C2 into one ACH matrix over a shared pool; the top row is
marked diagnostic ◆: the Commerce report's magnet-capacity projection _supports C2 while
opposing C1_. The substrate recolors under the stance lens — C2's support is concentrated
inside her own "Mitigation optimism" hull, which is exactly the assumption she flagged.

**Contest.** C1's tally rests on [A7.G], a single projection of defense demand growth. She
clicks through the citation badge to the source passage, judges it an extrapolation, marks the
component **questioned**, and **sets it aside (what-if)**: C1's tally recomputes instantly from
`+5 / −2` to `+4 / −2` — no model call. She runs **Find weaknesses** on
C1's strongest supporting argument: the top vulnerability is a **missing warrant** — the
inference from "China refines 90% of heavy rare earths" to "U.S. capabilities are at
risk" is never stated. **Complete argument** drafts it: _"concentration of an
irreplaceable processing stage in a single supplier makes downstream capabilities hostage
to that supplier's export decisions,"_ which she adds as an authored warrant pill and
edits. Then **Generate rebuttals** on C1 proposes a grounds-level attack drawn from the
RAND study's stockpile inventory — she adds it as a rebuttal pill so the strongest
counter-argument is part of the picture, not outside it. Finally she drops the
"Mitigation optimism" theme onto the canvas, links it to C2, and runs **Summarize into a
claim**; one candidate — grounded in that theme's evidence, with its licensing warrant
shown — she promotes via **Test as claim** into C3.

**Record & report.** After re-weighing all three, C1 leads on the tally (`+6 / −2`) with the
authored warrant and rebuttal in place; she records **Confirm** on C1 and **Question** on C2
(shields appear on the pills). Later she extends the mitigation theme with newly brushed
arguments; C2's chip flips to **"Themes changed — retest"**, and re-running moves it
further down. The exported brief ranks C1–C3 with categorical verdicts and their `+n / −m`
tallies, stance tables, her theme interpretations, and every finding footnoted to source
passages — the assumptions that drive the conclusion are now objects in the brief, not prose.

_The session touches every move exactly once and never leaves the main view; every AI
contribution arrived as cited structure the analyst explicitly accepted, and every one of
her edits changed the tally on screen._

---

## 7. Domain instantiation (use cases)

One loop, three domains. `UseCase` (`groundwork_shared`: `intelligence | science | policy`) is
the single enum, set per corpus in the Analysis Context (and at project creation), and it
changes **emphasis, never mechanics**: the operations, the tally semantics, the substrate, and
every interaction in §3 are identical across domains. Domain knowledge enters at exactly three
prompt boundaries:

1. **Extraction** (`apps/worker/prompts/use_cases.py` + `context.py`): a `<use_case>` block,
   domain-specific few-shot extraction examples, and temporal-validity guidance — all injected
   into the extraction prompt, examples dropped wholesale if over the token budget.
2. **Narration** (`apps/api/agents/prompts.py::USE_CASE_PROMPTS`): the persona block tells the
   narrator what matters in this domain — linchpin exposure and diagnostic evidence
   (intelligence), consensus vs. minority positions and validation status (science),
   stakeholder rebuttals and temporal validity (policy).
3. **The request**: every agent call carries the corpus's use case
   (`AgentRequest.use_case`, defaulting to `science`), so a corpus is never narrated under the
   wrong frame.

This is the paper's §6 story: three domain scenarios are three _instantiations_ of the same
interaction model — the domain lives in the prompts at the representation's boundaries, and
the shared representation plus the loop are domain-agnostic. That is also why Toulmin was the
right choice (field-agnostic components).

> **Open decision for the paper:** the draft's third scenario is _medical_ (GRADE
> evidence-to-decision), but the implemented enum value is `science` (scientific review, per
> the system's stated targets). Either evaluate the science use case in §6.3, or add a
> `medicine` value with its own extraction examples and persona block — a small, mechanical
> addition, but it must be decided before the study, not after.

## 8. What the paper should claim (and not claim)

**Claim:** a shared formal representation (Toulmin + stances + themes) as the _complete_
human–AI channel; contestability via deterministic semantics (I3/R4); organization-as-
signal with visible influence; ACH as first-class structure.

**Do not oversell:** the "multi-agent" architecture (analyst/evaluator/generator are
narration personas over deterministic backends — present them as such, it is the more
defensible and more interesting claim); extraction accuracy (the loop is designed to
surface and repair extraction errors, which is the point of R4). The operation set is not
a theoretical contribution — the contribution is the loop and its invariants.

---

## 9. Make-the-claims-true fixes (implemented)

Three places where the implementation used to contradict this document; all are now fixed,
and the paper can state each mechanism as fact.

1. **`complete` now generates** (`operations.py`): gap detection is followed by a
   constrained LLM call drafting the missing component per gap (missing warrant → warrant,
   missing backing → backing, unaddressed rebuttal → scoping qualifier), payload
   `{"type": "complete", candidates, gaps}`, each candidate promotable to a typed authored
   pill (`CompleteCard`).
2. **`rebuttal` now generates** (`operations.py`): after adversarial retrieval, an LLM
   proposes rebuttals at a declared attack level (claim / grounds / warrant), each naming
   its target handle and the counter-evidence handles that ground it, promotable to
   authored rebuttal pills (`RebuttalCard`). Generate is now symmetric: `claim` inverts
   structure, `rebuttal` attacks it, `complete` fills it. All three generators share the
   truncation-tolerant `extract_json_array` and pure, provider-free `coerce_*` validators.
3. **The free-text path is gone** (`routing.py`, `runtime.py`, `tools/` deleted): routing
   is the operation → narration-persona map, the runtime is operation-only, and there is
   no tool-calling loop, conversational mode, or conversation history. I1 is literally
   true: _every_ AI action is a typed operation on structure. (The paper's system section
   must drop the "grounded assistant / conversational agent" bullet accordingly.)
4. `summarize` groups themes by **topic cluster label** (fallback: claim type), so the
   summary card's themes match the substrate's cluster labels.
5. Operation labels are unified per §3's canonical vocabulary ("Marshal evidence"
   everywhere).

A second pass hardened the substrate ↔ workbench ping-pong (I2/I4):

6. **Citation-map keying bug fixed**: the map is keyed by bare handles (`"A1.W"`) but
   narration and the export brief looked up bracketed matches — every citation was silently
   stripped from narration text and brief footnotes. Lookups now strip brackets; the test
   fixtures that had encoded the wrong contract were corrected.
7. **Every rendered handle is now a live link** (`HandleChip` in `cards/primitives.tsx`):
   gap, stability, trace, and compare cards showed raw UUID fragments with no interactivity;
   generate, rebuttal, and complete candidates showed inert handle chips. All now
   hover-locate in the substrate and click-open the detail drawer, matching `EvidenceRow`
   and narration `CiteBadge` behavior. Raw UUIDs no longer appear anywhere in the UI.
8. **Authored backing pills phantom correctly**: they previously fell through to Claim
   Space; they now locate in Evidence Space with the backing color, so all six authored
   component kinds appear in the substrate.

Remaining optional polish: assessments are only settable from workspace pills; consider
exposing them in the argument detail drawer, where inspection (and hence judgement)
actually happens.
