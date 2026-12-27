# The Intermediate Representation

_Paper section draft. It follows the design requirements (R1–R5, `docs/interaction-model.md`
§5) and precedes the system section, so the text names no system mechanism. It defines the
representation the system will be shown to implement. Back matter below the closing rule
maps the formalism to the codebase and gives the implementation plan. The back matter is
not paper text._

---

## §4 The Intermediate Representation

The requirements above name qualities the collaboration must have. Every statement must be
traceable, every judgement correctable, every intervention consequential. A system can
pursue these qualities feature by feature, or it can adopt a representation in which they
hold by construction. We take the second route. This section defines an intermediate
representation between analyst and AI. We use the term in the compiler sense. The analyst's
reading of the corpus and the model's generation both compile into the same typed
structure, and everything either party contributes is expressed in it. Neither party
addresses the other in free text.

The representation has three parts. A typed graph holds the state of the analysis. A closed
set of operations is the only way the state changes. A deterministic semantics computes
every judgement shown on screen. A session is then a sequence of operations over one
artifact, and the requirements become invariants of the representation rather than goals of
the implementation. The approach follows what grammars of graphics did for visualization
[Vega-Lite]. A small formal core replaces a gallery of capabilities, and the system becomes
its reference implementation.

### 4.1 The Toulmin model

Toulmin [1958] decomposes an argument into six functional roles. A claim is the assertion
at stake. Grounds are the evidence offered for it. A warrant is the rule that licenses the
step from grounds to claim. Backing supports the warrant's authority. A qualifier states
how strongly the claim is held. A rebuttal states the conditions under which it fails.

Three properties make this model the right intermediate representation. First, the roles
are functional rather than domain specific, so the same six kinds describe an intelligence
assessment, a literature review, and a policy memo. Second, the roles sit at a workable
granularity for both parties. Each is a text span, small enough for a model to extract and
cite reliably, and large enough for a person to verify against the source. Third, the model
connects to formal argumentation. The three ways a rebuttal can attack an argument, on its
claim, on its grounds, or on its warrant, are the attack forms of structured argumentation
[ASPIC+], and support and attack relations between components induce the bipolar frameworks
whose semantics we adopt in §4.4. Toulmin's layout supplies the vocabulary a person can
read and write. Formal argumentation supplies the calculus a machine can evaluate. The
representation joins the two.

### 4.2 The graph

Nodes take one of seven kinds. Six are the Toulmin roles, abbreviated C, G, W, B, Q, and R.
The seventh is the theme, a named group of components that records how the analyst has
organized the corpus. Edges take one of the kinds below. The type graph fixes which kinds
each edge may connect, and this table is the whole static contract.

| Edge kind             | Typing                       | Reading                                |
| --------------------- | ---------------------------- | -------------------------------------- |
| `grounds_for`         | G → C                        | evidence for the claim                 |
| `warrants`            | W → C                        | licenses the grounds→claim inference   |
| `backs`               | B → W                        | authority for the warrant              |
| `qualifies`           | Q → C                        | scopes the claim                       |
| `rebuts`              | R → C \| G \| W              | attack at one of three levels          |
| corpus relations      | C → C, W → W                 | `corroborates`, `replicates`, `refines`, `contends`, `similar` — extracted, read-only |
| `supports`, `attacks` | evidence → C, weight ∈ (0,1] | stance assigned by the AI, overridable |
| `member_of`           | component → Θ                | theme membership                       |
| authored relations    | analyst-drawn, relabelable   | e.g. corroborates, draws on            |

Every node carries its text, a source span if it comes from a document, an origin marking it
as extracted, annotated, authored, or generated, an optional standing judgement of confirmed, questioned,
or rejected, and kind-specific categorical qualities such as validation status, qualifier
strength, and backing provenance. The type graph admits no numeric confidence on any
component. The one number in the graph is the stance weight. It is an internal input to the
semantics and is never displayed.

The graph has two layers. The corpus graph holds what the documents say. Its extracted part is
immutable. The analyst can label a passage that extraction missed, which adds a component
with a source span and the origin annotated. Labels only add. The workspace is the analyst's graph. Its nodes either reference corpus
nodes or are authored, and a partial injective map records which workspace nodes reference
which corpus nodes. To an operation on the workspace, the corpus graph is read-only
context. This split has three consequences. Analyses can be repeated and compared because
the extracted corpus never moves under them, and the origin tells every label apart from it.
Several inquiries can diverge over one shared corpus.
Extraction errors are handled by judgement rather than mutation, so the record of what the
extractor produced is never destroyed (R4, R5).

Five constraints define well-formedness. Every element respects the typing table.
References never dangle, so deleting a node deletes its edges. Each evidence and claim pair
carries at most one effective stance edge. A theme's members belong to one semantic space.
Every workspace element records its origin and the operation that introduced it. Every
operation preserves these constraints (§4.6), so every reachable state is well-formed and
no invalid state ever needs explaining to the user.

### 4.3 Operations

An operation has a name, an actor, a match, a guard, and an effect. The match is a typed
pattern over the graph. The guard is a decidable side condition. The effect adds, deletes,
or relabels workspace elements. Each operation is a rule of typed graph transformation
[Ehrig et al.]. We state guards and effects directly because every guard here is a typing
or cardinality check. The catalog is closed. Twelve analyst operations write the workspace,
two write labels on the corpus, and three families of AI operations read it. Anything an interface built on this representation
offers must be one of these.

**Analyst operations**, the only writes to structure.

|            | Operation            | Guard                             | Effect                            |
| ---------- | -------------------- | --------------------------------- | --------------------------------- |
| _compose_  | `MATERIALIZE(x)`     | x in corpus, not yet referenced   | add reference node                |
|            | `AUTHOR(k, text)`    | k a Toulmin kind                  | add authored node of kind k       |
|            | `LINK(u, v, r)`      | r admissible for (kind u, kind v) | add authored edge                 |
|            | `RELABEL(e, r)`      | e authored, r admissible          | rewrite edge kind                 |
|            | `DELETE(x)`          | x in workspace                    | remove x and incident edges       |
| _organize_ | `GROUP(S, label)`    | S in corpus, one space, \|S\| ≥ 2 | add theme and memberships         |
|            | `INTERPRET(θ, text)` | θ a theme                         | set the theme's interpretation    |
|            | `DISSOLVE(θ)`        | θ a theme                         | remove theme and memberships      |
| _curate_   | `OVERRIDE(e, s)`     | e a stance edge                   | set override, retain prior stance |
|            | `SET_ASIDE(v)`       | v in an evidence pool             | stance to neutral, reversible     |
|            | `ASSESS(x, j)`       | j a standing judgement            | set judgement attribute           |
| _adopt_    | `PROMOTE(δ)`         | δ a well-typed AI proposal        | apply δ, origin generated         |

**Corpus operations**, also reserved for the analyst.

| Operation           | Guard                                                                    | Effect                                    |
| ------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| `LABEL(k, s, a)`    | s a span inside one block, not yet labeled k; a an argument unless k = C | add component of kind k, origin annotated |
| `UNLABEL(x)`        | x annotated                                                              | remove x; a claim takes its argument along |

A claim label opens a new argument. Every other label joins an existing one, and its edge
follows from its kind. Backing attaches to the warrant, and every other kind attaches to the
claim. An extracted component can never be removed, so a claim that extracted evidence has joined
stays. A warrant with backing stays until the backing is removed.

**AI operations** never write structure. They are functions of the graph, in three
families.

_Queries_ read a selection and return a report together with the subgraph they matched.
The descriptive and evaluative operations belong here. Every reference in the report names
an element of the match, so a citation is not decoration added to prose. The citation is
the match, made visible (R5).

_Groundings_ retrieve an evidence pool for the analyst's claims and classify each item's
stance toward them. Grounding is the single AI write. It is confined to the stance layer,
and every stance edge it creates is subject to `OVERRIDE` (R3, R4).

_Proposals_ are generated candidate structure, such as candidate claims, rebuttals, and
missing components. Each proposal is itself an instance of the representation, a bundle of
`AUTHOR` and `LINK` effects, and it is type-checked before it is shown. It enters the
workspace only through `PROMOTE` (R2). An ill-typed model output fails the guard and never
becomes a proposal.

Two facts about this catalog carry the design requirements. The first is the partition by
actor. The AI cannot fire analyst operations, and every insertion of structure is an
analyst act, `PROMOTE` included. Nothing enters the analyst's structure without an explicit
decision. Consent is not a policy but the absence of a rule. The second concerns stance.
The semantics consumes the analyst's override where one exists and the model's label
otherwise, and re-grounding never overwrites an override. Contesting the AI is a state
change, not a renegotiation with a model.

### 4.4 Semantics

The stance layer records, for each claim under test, how every piece of retrieved evidence
bears on it. **The unit of evidence is the Toulmin component**, not the argument that
contains it: a single source argument can enter the pool as grounds that support a claim and
as a rebuttal that attacks it, and each is its own stance-bearing node. Each effective stance
edge is `supports` or `attacks`.

A claim's verdict is a **tally** of its effective stance edges: the count of supporting
components and the count of opposing components, reported as `+n / −m` and read off a small
categorical ladder — _no bearing evidence_ (no non-neutral edge), _refuted_ (only attacks),
_contested_ (support equals attack), _leans_ either way, _supported_ (only support). We
deliberately compute no aggregated strength and display no number: the analyst reasons about
_which_ evidence bears and how, not about a synthesized score they cannot audit. Competing
claims are ranked by tally margin (`n − m`); ties are reported as ties, and a claim whose
opposing count is at least its supporting count is never crowned. The one number the pipeline
holds — the model's stance-classification confidence — is used only to order evidence within a
stance column and is never summed or shown.

Reducing the verdict to a tally, rather than a quantitative bipolar argumentation semantics
[Baroni et al.], is a design choice, not a limitation of the representation: the stance layer
is a bipolar framework, and any gradual member could evaluate it. We decline to, because at
component granularity a claim routinely draws ten supporting and seven opposing components, and
every product-style aggregation saturates there — collapsing distinct evidential situations to a
single indistinct number the interface would then have to justify. A tally stays legible at that
granularity and keeps every verdict traceable to the exact components behind it.

The verdict is a pure function of the graph. This is the formal content of R4. Any operation
that touches the stance layer or the evidence pool is followed by recomputation, with no model
call and no hidden state. Purity also gives path independence. Two edit sequences that reach the
same graph yield the same verdict, so the order of exploration never contaminates the outcome.

### 4.5 Sessions

A session is a sequence of operations recorded in an append-only log. Three capabilities
that systems build separately are readings of this log.

_Provenance and replay._ Every workspace element names the operation that introduced it,
and folding the log reconstructs the state. AI outputs are recorded, so replay is
deterministic. A compiled report is a serialization of the log (R5).

_Trajectory._ Re-tallying after each operation traces how every verdict moved under the
analyst's curation and attributes each movement to the operation responsible.

_Staleness._ Every AI operation records a signature of its match. A recorded result is
stale exactly when a later operation rewrote part of that match. Reorganizing therefore
demands re-grounding but never silently triggers it (R4).

### 4.6 Properties

The representation upgrades the design requirements to checkable properties of any
conforming implementation.

- **P1 Closure.** Every operation preserves well-formedness, so all reachable states are
  valid (R4).
- **P2 Provenance completeness.** Every workspace element is introduced by exactly one
  logged operation, and replaying the log reconstructs the state (R5).
- **P3 Analyst authority.** AI writes are confined to the stance layer, and every
  insertion of structure is an analyst act (R2, R4).
- **P4 Judgement determinism.** The semantics is pure. Verdicts depend on the state, not
  on the path to it, and independent curation edits commute (R4).
- **P5 Staleness soundness.** Any operation that rewrites a recorded match marks the
  dependent results stale before they are next shown (R4).

Each property is checkable mechanically. P1 by a per-rule argument and property testing,
P2 by replay, P3 by inspection of the log, P4 by permutation, P5 by unit test. The system
in the next section is evaluated against exactly this list.

### 4.7 Scope

We claim the representation and its operational discipline, not the ingredients. The
rewriting machinery is textbook typed graph transformation. The representation is kin to
typed argument networks [AIF]. The stance layer is a bipolar argumentation framework, and the
representation is agnostic to how it is evaluated; we read it with a tally rather than a
gradual member, for the legibility reasons in §4.4. Nor does the representation constrain the
language model itself. Models remain free-form generators. It constrains the
boundary. A model contribution can be a report over a match, a stance label, or a typed
proposal. It can never be a write to the analyst's structure. For human–AI analysis the
boundary is the right place for formality. It is where trust is decided, and it is small
enough to verify.

---

## Back matter (not paper text)

### Formalism ↔ implementation (all implemented)

| Formal object                    | In the codebase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| type graph, admissibility        | `groundwork_shared/grammar.py` (`NodeKind`, `EdgeKind`, `ADMISSIBLE`, `AUTHORABLE_EDGES`), codegen via `make grammar` → `apps/web/src/lib/grammar.gen.ts` + logic in `grammar.ts`                                                                                                                                                                                                                                                                                                                   |
| well-formedness                  | `check_well_formed` (Python); guards inside `applyOperation` (TS) keep every reachable state valid                                                                                                                                                                                                                                                                                                                                                                                                  |
| corpus graph                     | extraction pipeline output (PG tables + Qdrant + projections), assembled by `repositories/views/argument_graph.py`, which enforces **argument locality**: a component's structural edge resolves only within its own argument (stored target FKs pointing outside it — or filtered out by `as_of` — are ignored, never emitted as dangling or cross-argument edges). Cross-argument relations are `CORPUS_RELATIONS` only (`CORROBORATES`/`REPLICATES`/`REFINES`/`CONTENDS`/`SIMILAR`), one per `RelationType` via `_RELATION_EDGE`. Tested in `apps/api/tests/test_argument_graph_edges.py` |
| `LABEL`, `UNLABEL`               | `services/annotation.py` behind `POST /documents/{id}/annotations` and `DELETE /annotations/{id}`; `ComponentOrigin` on every component row; `annotation_target` in `grammar.py` gives the edge. Stored with the corpus and shared by its workspaces, so not part of `Workspace.log` |
| workspace, reference map         | `stores/workspace-ops.ts` state types; ref = pill `componentId`                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `MATERIALIZE` … `RECORD`         | `OperationParams` / `applyOperation` in `workspace-ops.ts`; every store action constructs a record and dispatches through it                                                                                                                                                                                                                                                                                                                                                                        |
| operation log                    | `Workspace.log` (persisted in full); `curateResult` and `setStance` turn every stance change into `OVERRIDE`/`SET_ASIDE` records that the reducer applies                                                                                                                                                                                                                                                                                                                                                                                  |
| queries / groundings / proposals | Analyse+Evaluate ops · evidence/weigh/impact (`agents/operations/grounding.py`) · Generate ops (`agents/operations/generation.py`), candidates validated by `validate_proposal` before streaming                                                                                                                                                                                                                                                                                                                                |
| promotion                        | `promote` store action (`PROMOTE`), typed links resolved via `promoteCandidate` in `features/workspace/add.ts`                                                                                                                                                                                                                                                                                                                                                                                      |
| citation as match                | `citation_map` (bare handles)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| semantics (tally)                | stance classification + in `agents/operations/grounding.py`; the count is `tallyOf` in `lib/evidence.ts`, a pure function of the stances; evidence nodes are **components**, keyed by `component_id`. No aggregated strength is computed or stored                                                                                                                                                                                                                                                                            |
| override composition             | stance override + `prior_stance` bucket in payloads                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| match signature                  | `matchSignature` (themes + selection + assessments over the match), stored per result                                                                                                                                                                                                                                                                                                                                                                                                               |
| report as log serialization      | `buildBrief` appends an "Appendix — derivation log" rendering every `Workspace.log` record (actor + operation), so the compiled brief carries its own derivation (P2)                                                                                                                                                                                                                                                                                                                               |

Found alignments, zero cost: `RebuttalType` already encodes rebutting/undermining/
undercutting; the corpus graph builder already emits `UNDERMINES` only as R→W (undercut)
and `REBUTS` as R→C (rebut).

### Property tests

- P1 closure and guard rejection: `apps/web/src/stores/__tests__/workspace-ops.test.ts`
  and `packages/shared/tests/test_grammar.py` (`check_well_formed`).
- P2 replay determinism: fold of the log equals the live workspace, stance curation included (node ids and promote
  edge ids are carried in the records, so replay is exact).
- P3 analyst authority: `applyOperation` rejects agent actors on every operation except
  `RECORD`, and analyst actors on `RECORD`; the partition is asserted in both languages.
- P4 judgement determinism: independent `OVERRIDE`/`SET_ASIDE` records commute; set-aside
  is invertible through the retained prior stance.
- P5 staleness soundness: `matchSignature` moves exactly when themes or assessments over
  the match change.
- Spec freshness: `test_generated_typescript_is_fresh` fails if `grammar.gen.ts` drifts
  from `grammar.py`; `make lint` runs the same check.

### Remaining paper artifacts

The type-graph figure and the operation-catalog table for the paper should be generated
from `grammar.py` so paper and implementation cannot drift.

### References for the paper

- Toulmin. _The Uses of Argument._ Cambridge, 1958.
- Ehrig, Ehrig, Prange, Taentzer. _Fundamentals of Algebraic Graph Transformation._ Springer, 2006.
- Chesñevar et al. Towards an Argument Interchange Format. _Knowl. Eng. Review_, 2006.
- Modgil, Prakken. The ASPIC+ framework for structured argumentation: a tutorial. _Argument & Computation_, 2014.
- Baroni, Rago, Toni. From fine-grained properties to broad principles for gradual argumentation. _IJAR_, 2019.
- Satyanarayan, Moritz, Wongsuphasawat, Heer. Vega-Lite: A Grammar of Interactive Graphics. _IEEE TVCG_, 2017.
- Heuer. _Psychology of Intelligence Analysis._ CIA CSI, 1999.
