# Corpus workbench (`components/Workbench.tsx`)

There is no separate home page — `routes/index.tsx` and `routes/corpus/$corpusId.tsx` both render
the same `Workbench({ corpusId: string | null })`; `/` passes `null` and every panel renders its
normal empty state (empty 2×2 substrate grid, Sources prompting "Select or create a project",
`features/workspace/EmptyWorkspace`) instead of a bespoke landing page. Projects are created from
`features/corpus/CreateCorpusDialog`, reachable from `ProjectSwitcher`'s "New project" row, which
navigates into `/corpus/$corpusId` on success.

`TopNav` over three resizable columns — left a `ProjectSwitcher` dropdown (corpus name or "Select a
project", filterable list of all corpora via `useCorpora`, `components/Popover.tsx` primitive,
"New project" footer) replacing a plain title, right-aligned (directly beside the docs/settings
icon buttons, not centered) a backend-driven `features/search/SearchBar` — only rendered when a
corpus is selected (`GET /corpora/{id}/search`, ILIKE across all six component tables via
`repositories/search.py`, debounced, kind-tagged results that open the argument detail drawer +
highlight the substrate on select — semantic embedding search stays internal to the agent via
`services/search.py::semantic_search`, unrelated to this keyword search), then docs +
`CorpusActionsMenu` (hidden without a corpus). Collapsed Sources renders as an icon-only strip
(with the "Sources" label rotated vertical) matching the exact pixel width of the navbar's
logo-plus-divider column (45px: 12px header padding + 20px logo + 12px gap + 1px divider).

There is no chat surface. Every agent capability is reached through the workspace as a headless
operation that streams into a `ResultNode`; the shared streaming endpoint is `POST /corpora/{id}/agent`
(`routes/agent.py` → `services/agent.py::agent_stream`), consumed by `features/agent/api.ts`
(`streamAgent`). `features/agent/` holds only that client and the result `cards/`.

## Sources (`features/sources/`)

Document upload/list + Run pipeline, and a **collapsible** `SourceReader` (bottom) that renders
the document's **contents** — argument `source_span_text` passages with claim/grounds mentions
highlighted by component color. Backed by `GET /documents/{id}/reader`
(`ArgumentService.get_document_reader`); span alignment is robust: stored offsets are only trusted
when they reproduce the component text, otherwise a fuzzy token-sequence search locates it, and
all spans snap to word boundaries (`_span_for` / `_fuzzy_find` / `_snap_to_words`, tested in
`test_reader_spans.py`). Highlights use the `gw-mark` CSS class (`box-decoration-break: clone`,
hover/active states) and are hover-linked both ways with the substrate (`hoveredComponentId` /
`citationHoverComponentId` / selection); hovering a passage lights its whole argument
(`hoveredArgument`).

**Extraction progress** (`features/pipeline/PipelineProgress.tsx`): while a run is active, a strip
pinned under the panel header replaces the extract button — current stage, documents done, one 3px
bar, elapsed and a rough time left. Clicking it expands the same information the CLI prints
(`ConsoleReporter`): a row per in-flight document with its stage, counter, mini bar and the item
being worked on (the claim text mid-extraction), plus a scrolling log of finished stages with their
durations. Fed by `GET /pipeline/{run_id}/stream` (SSE) folded through pure, tested
`pipeline/activity.ts` — `overallProgress` gives the document phase the first 60 % of the bar,
crediting in-flight documents by how far their current stage has run, and follows the published
milestones through the corpus stages. The polled run row still drives the strip after a reload, so
nothing depends on having been connected from the start. See `docs/ingestion-pipeline.md`
§Live progress.

**Document spine** (`DocumentSpine.tsx` over pure `coverage.ts`, tested): a 2px track above the
reader placing every passage at its true character offset in the document, so the *gaps* are the
finding — an analyst sees at a glance that the middle of a paper yielded nothing. Requires
`ReaderPassage.start`/`.end` (the argument's `source_span_start`/`_end`, added to the wire for
this). The same `documentCoverage` drives a 3px `CoverageBar` on **every row of the document
list**, so extraction density is comparable across the corpus before opening anything (real corpus:
10%–79%). That needs offsets on the list payload, hence `DocumentRead.argument_spans`, filled by one
batched `DocumentRepository.argument_spans` query for all documents at once — never per row.
`documentCoverage` therefore takes the minimal `ArgumentSpan` shape, which `ReaderPassage`
structurally satisfies. Above the bar each row carries a one-line stat strip (`document-meta.ts`,
pure + tested): **sentences · arguments extracted · approximate tokens**. The argument count is just
`argument_spans.length` — the payload the bar already needs — and the token figure is `char_count`
over the same `CHARS_PER_TOKEN = 4` the cost estimate uses, so a row and the extraction estimate can
never tell different stories. `char_count` is **0 for anything uploaded before that column existed**
(`make corpus-measure` backfills it), so the token chip is omitted rather than showing a false zero;
`0 arguments`, by contrast, is shown, since a document that yielded nothing is worth seeing. Chips
are `whitespace-nowrap` and wrap as units — the panel is ~200px of usable width, so the strip runs
to a second line rather than truncating or splitting a figure from its unit. Hovering a segment sets `hoveredArgument`, so the substrate lights up; hovering a dot in the
substrate lights the segment and the passage (`data-hovered` on `.gw-passage`) — the spine is the
cheapest place to see *where in the source* a scatterplot cluster lives. Clicking scrolls the
passage into view, which makes the reader navigable in long documents. The caption reports passage
count, covered fraction, and the longest argument-free stretch when it exceeds 15%.
**Scale caveat:** the parsed document text is never persisted (MinIO holds the original PDF, PG
holds only passages), so the denominator is the end of the *last* extracted passage. Leading and
interior gaps are exact; a trailing gap is invisible. The caption's tooltip says so. Fixing it
properly means persisting a character count at ingestion — a migration plus re-extraction.

Reader highlights and spine segments are colored by `useBridgeColors`, so the **visual bridge**
now spans all three views: re-bind a substrate panel's color to validation status or qualifier
strength and the source text recolors to match. With the default `none` encoding no attribute owns
the color channel, so highlights fall back to the neutral reader styling and the pill swatch is
absent — component kind is carried by shape everywhere instead (see **Shape vocabulary**). The panel-header **crosshair** opens `ExtractionFocusDialog` — a corpus-level
"what matters to you" (`CorpusContext.extraction_focus`, JSONB so no migration) injected into the
extraction prompt as `<extraction_focus>` with an optional save-&-re-run; the navbar gear keeps
the full Analysis Context sheet (which must preserve `extraction_focus` on save). The **argument
detail drawer** slides in on the **left** (over Sources), never covering the workspace.

## Workspace (`features/workspace/`)

A `ReactFlowProvider`-wrapped column: a slim `CommandBar` strip sits above the canvas, and every
other control floats over the React Flow (`@xyflow/react`) pane as a `Panel`. Top-right the
`ClaimBar` status cluster, bottom-left the canvas controls (**add node**, zoom, fit, **Tidy
layout**, Balance, export, clear) above a wrap-capable `EdgeLegend` card (`max-w-[72%]`, so it
never runs off screen or under the controls), bottom-right the minimap. `AddNodeMenu` (the +
button opening a small popup) is the manual authoring entry point — one item per authored kind
(Claim/Evidence/Warrant/Backing/Qualifier/Rebuttal); the Claim item places the pill in the claim
column (`nextClaimPosition`) and focuses the camera on it. The `ClaimBar`
deliberately does **not** list the claims (they live on the canvas as `ClaimPill`s — listing them
twice was noise); it carries only the staleness **retest chip** and **Compare** and disappears
entirely when neither applies.

**Tidy layout** (`relayout.ts`, pure + tested) recomputes every node position on demand: a
Sugiyama-lite pass — longest-path layering along edge direction (cycle-safe), barycenter ordering
sweeps, per-layer column widths from measured node sizes — so evidence flows left → claims →
results; disconnected subgraphs stack vertically and isolated nodes pack into rows below. The
move is **animated in local React Flow state** (`animateNodePositions`: rAF + cubic ease writing
`setNodes` positions so edges track every frame) and committed to the store only on completion.

### Command bar

The `CommandBar` (the slim strip above the canvas — a centered pill input, `/` focuses it) is
the workspace's natural-language starting point. It is **not a chat**: the utterance goes to
`POST /corpora/{id}/command`, where an LLM
(`agents/command.py`) translates it into exactly one typed directive — validated by
`coerce_directive`, never free prose — and the client executes it through ordinary grammar
operations:

- **gather** ("get me all evidence about export controls", "add one backing about Europe") — the
  backend runs `semantic_search` over the query and returns argument ids + requested kinds + the
  requested **count** (null when the analyst named no amount); `selectGatherComponents`
  (`command.ts`, pure + tested) filters the cached argument graph by retrieval rank, kind, and
  what is already on the canvas, takes the count best-ranked matches (cap `GATHER_LIMIT` when
  unstated), then MATERIALIZEs the components and focuses the camera on them.
- **frame** ("does China have a missile program?") — the backend returns 1–3 declarative claim
  statements (a yes/no question yields the claim and its opposite); each is AUTHORed as a
  `ClaimPill` in the claim column, ready for Marshal Evidence / Weigh Claims.
- **unclear** — nothing is executed; the reply says what the bar can do.

The bar answers with a single dismissible reply line plus an outcome chip (`+6 grounds`,
`2 claims`) — one exchange at a time, no transcript. Nothing an utterance triggers bypasses the
operation log: gather is MATERIALIZE, frame is AUTHOR, and the interpreter can add nothing to
the canvas by itself.

The canvas holds Toulmin **pills** (`ToulminPill`) plus analyst-**authored** nodes (origin
`"authored"`): **claims** (`ClaimPill`, componentType `claim`, labelled C1…, authored from the
add-node menu or a command-bar **frame** directive — both land through the same AUTHOR
operation and claim column), **evidence
notes** (`NotePill`, componentType `grounds`, labelled E1…), and **warrants/backing/qualifiers/
rebuttals** (`AuthoredPill`, one generic editable pill parameterized by componentType, labelled
W1…/B1…/Q1…/R1…) — these carry no operation buttons, they exist purely to let an analyst
hand-build argument structure alongside extracted components (and are the promotion target for
`rebuttal`/`complete` candidates).

All three share **one** editor, `AuthoredText` — the paragraph, the textarea, the commit/escape
keys and the **draft assist**, so the three pills only pass a kind, a placeholder and a read-mode
clamp. An empty pill opens in edit mode; once the analyst has jotted *anything*, a small
**Draft** button (`POST /draft`, `agents/draft.py`, `clean_draft` tested) offers to phrase the
note as a well-formed component of that kind. The reply lands in a **suggestion panel under the
textarea, never in the field** — the analyst reads it, then "Use and adjust" copies it into the
textarea (still uncommitted, still editable) or the ✕ discards it. Only the analyst's own
blur/⌘↵ commit writes an AUTHOR record, so P3 holds: the model proposes wording, it never inserts
structure and never lands text unreviewed. Every button in the panel is `onMouseDown`-guarded
against stealing focus, because a blur would commit and close the editor out from under the
review. The request carries the pill's kind, the note, and the text of its **linked neighbours on
canvas** (`buildDraftContexts`, tested, capped at 6) — that context is what makes a drafted
warrant or backing worth anything. The prompt is explicitly told to sharpen the note and never
invent findings, numbers, sources, or dates.

A single claim runs **Marshal Evidence** (`evidence` op); ≥2 run **Weigh Claims** (`weigh` op);
an evidence note runs **Trace Impact** (`impact` op → which corpus claims it strengthens/weakens).
All ground free text in the corpus: retrieve → batched LLM stance classification
(`agents/stance.py`) → for evidence/weigh a per-claim **tally** of supporting vs. opposing
components, streamed headlessly like any operation (`agents/hypothesis.py`). Cards
`EvidenceCard`/`WeighCard`/`ImpactCard` render a support summary (`+n / −m` + tier) / ranked
leaderboard / strengthens–weakens list with **click-to-override stance**, recomputed live via
`POST /corpora/{id}/hypothesis/reweigh` (`routes/hypothesis.py`, pure recompute, no LLM);
overrides sync back into the stored result payload (`onPayloadChange` →
`workspace-store.updateResult`) so the substrate lens follows. The `EvidenceCard` also carries a
**what-if set-aside** column (stance → neutral drops the item and re-tallies), and a
**verdict recorder** (Confirm/Question/Reject) that writes a durable `assessment`
keyed to the authored claim (`authored:<id>`), shown as a shield on the `ClaimPill` and carried
into the export brief. The `WeighCard` shares the same `VerdictControl` (in
`cards/claim-view.tsx`) per expanded ranked row plus a crowned leader-and-margin headline, so a
Compare run ends in a recordable decision (`ASSESS`).

Pills + operation **result nodes** (`ResultNode`) persist per corpus in
`stores/workspace-store.ts` (localStorage `groundwork-workspaces`); structural/stance/provenance
edges are derived and never stored, but analyst-drawn **authored links** (`ManualEdge`) are
persisted alongside nodes. Rehydration settles orphaned `running` results (reload mid-stream) to
done/error (`onRehydrateStorage`) so nothing spins forever. Streaming updates are **throttled**:
`runOperation` buffers `message.delta`/`reasoning` events and flushes to the store every
`STREAM_FLUSH_MS` (120 ms) — per-chunk store writes re-rendered the whole canvas and froze the
workbench during generation.

Pills are added via `features/workspace/add.ts` (`addComponents` / `addArgumentContext` /
`addGenerated`) — **only on explicit user action**: operations never auto-materialize cited
components onto the canvas (that flooded it). Instead, `[A1.G]` handles in result narration render
as **interactive citation badges** (`CiteBadge` in `ResultNode`): hover lights the exact component
in the substrate (`citationHover` / `hoveredArgument`), click selects + opens argument detail;
evidence rows keep their explicit `+` add button. Operations live in the **node context menu**
(a flat list, acting on the multi-selection when the clicked pill is part of it — there is no
floating toolbar), filtered per pill by `OperationDef.relevantFor` (`lib/operations.ts`);
**summarize** and **complete** are not offered from this menu — their backends and cards exist
(see `docs/agent.md`) but they have no current trigger. **trace** additionally
hides once every component of the selected argument(s) is already on canvas (`data.expandable ===
0` for every selected pill), since there is nothing left to reveal. Running an operation (or a
substrate request via
`workspace-store.requestOperation`) streams the agent **headlessly** and materializes a
`ResultNode` on the canvas — the analyst never leaves the main view. `requestOperation` pushes
onto an `operationQueue` (not a single slot) so a batch of runs — e.g. retesting every stale
hypothesis — is not collapsed to the last one. Single click selects; **double-click opens the
argument detail drawer**, which also closes on any outside click.

**A multi-selection gets the full menu, not just Delete.** Right-clicking one — whether on a node
or on React Flow's selection overlay, which is what actually swallows the click once ≥2 nodes are
selected — routes through `uniformSelection`: if every selected node has the **same node type**,
`WorkspaceNodeContextMenu` opens on a representative and acts on the whole selection (operations
filtered by the union of their kinds, `AssessRow` writing to every `componentId`, a single
`Remove n nodes`). Only a genuinely **mixed** selection falls back to `SelectionContextMenu` and
its lone bulk **Delete**. Every menu branch gates its single-target items (`Open detail`, `Show
argument structure`, `Expand argument`, `Find evidence`, `Trace impact`, the theme actions) behind
`multi`, so a multi-selection is never offered an action that would silently run on one arbitrary
member; `AssessRow` shows no active state under `multi`, because the representative's status is
not the selection's.

The canvas uses **semantic zoom** (`zoom-tier.ts`: `useZoomTier` → `tierFor`, tiers full ≥0.8 /
mid ≥0.55 / min ≥0.32 / **overview** below; canvas `minZoom` 0.12). The base thresholds are scaled
by a per-user **zoom-detail** setting (`ui-store.zoomDensity`: `detailed` 0.68× · `standard` 1× ·
`compact` 1.5×) so an analyst can make cards collapse to shapes sooner or hold full detail longer;
the control is a three-way segmented control in `CanvasSettingsMenu` (the gear button in the
bottom-left canvas controls), persisted in localStorage. Zoomed out, `ToulminPill`s become glyph
cards — kind mark (`KindMark`), stance chip, 2-line gist,
theme-count footer — and when a stance lens is active the whole card is **tinted by
evidential role** (mid/min tiers only), so a zoomed-out evidence column reads as a green/red chart
against its claim. Zooming in adds full text, the retrieval `rationale` (italic, full tier only),
and editing controls; editing forces full detail.

At the deepest **overview** tier the zoomed-out canvas commits to one **icon language**: aggregates
render as **circles**, atomic components as **rounded-square chips** — shape encodes kind. The claim
pill drops prose and becomes a **circular tally medallion** (`SupportTally` in `glyphs.tsx`, in a
108px dashed-circle footprint that mirrors the collapsed-argument donut): the `+n / −m` counts
centered, green for supporting and red for opposing, with the claim label + crown carried in the
caption below. No bearing evidence renders a center "—", **never a 0% dial** (0% would read as
refuted; absence is ungrounded). The medallion **counter-scales as one unit** — dashed footprint and
label together (`useCounterScale`: `clamp(target/(base·zoom), 1, max)`, quantized to 0.1 steps so
nodes don't re-render every zoom
frame, then CSS-transitioned so motion stays fluid; caption cap 2.2, medallion cap 1.8). The
scaled wrapper holds the `ConnectHandles` too, so they ride the enlarged glyph and stay draggable;
`useUpdateNodeInternals` re-measures them whenever the scale changes so edges land on the visible
handle. Crown and caption are positioned off the **scaled** radius, not the layout box. Tidy (`handleRelayout` → `computeRelayout`) spaces nodes by
**tier-independent nominal sizes** (`NOMINAL_NODE_SIZE`, `max`'d with the measured box) so the
layout reserves room for the largest representation and overview glyphs never crowd — regardless of
which tier you tidy at. `ToulminPill` and `AuthoredPill` collapse to a
counter-scaled **`GlyphToken`** — a large solid **kind mark** (shadowed, no left color bar), a
lens **stance dot**, and a single halo-backed **TF-IDF keyword tag**
(`keywords.ts`, `keywordsByNode`, pure + tested: term-freq × inverse-doc-freq over the on-canvas
node texts, computed once in `WorkspaceCanvas` and threaded through node `data.keyword`) so a node
reads as shape + its one distinctive term; the chip's cap (2.4) keeps it inside its
footprint. Collapsed `ArgumentNode`s counter-scale the same way — the donut, folded count, and
`ARGUMENT` label scale as one glyph (cap 1.9), with the expand affordance parked on the ring's
top-right diagonal and the claim caption below the scaled radius. `ResultNode`/`ThemePill`/`NotePill` still alias overview to their min glyph-card. Result nodes at min tier show a **payload-aware verdict headline** (`payloadHeadline`
in `ResultNode.tsx`: "Leading: … · +3 / −1", gap counts, …) instead of raw text. A `ToulminPill`
whose argument is not fully on canvas carries a plain **`+n more`** button; clicking it (or "Show
argument structure" in the context menu)
MATERIALIZEs the missing siblings in a Toulmin-ordered column beside the pill
(`layoutArgumentContext` in `layout.ts`, tested) and frames them — structural edges derive
automatically, so a chain's grounds/warrants/rebuttals are one click away instead of hidden.

### Collapsed arguments

(`collapse.ts` pure + tested, `ArgumentNode.tsx`, presentation state in
`Workspace.collapsedArguments`.) Any corpus argument on the canvas can be **collapsed into a
single argument node** ("Collapse argument (n)" in the **claim** pill's context menu only): its
claim and
exclusive satellites fold into one node. **Collapsed is a circle, expanded is rectangles** — the
shape carries the state. The circle wears a **composition donut** (`argumentComposition` +
`donutSegments`, both pure + tested): one arc per Toulmin kind, sized by how many of that kind the
stack holds, drawn in the single mark ink — so "mostly evidence" or "two rebuttals" reads at a
glance without expanding. The folded count sits in the middle, the claim gist captions
below (absolutely positioned, so the node's measured bounds stay the circle and edges anchor to
it), with the lens stance chip and shared count beneath. Components **shared with other
arguments stay out** — `sharedComponentIds` keeps any non-claim component that has a structural
edge to another on-canvas argument (or an analyst-drawn link outside its argument) on the canvas,
so shared evidence sits _between_ the argument nodes that draw on it; the card shows an "n
shared" note. Claims are never shared out — a claim _is_ its argument.

Collapse is **presentation, not an operation**: like position moves it is unlogged, the folded
member nodes stay in `Workspace.nodes` (op-log replay, staleness signatures, and export are
untouched), and `collapseRemap` + `remapCollapsedEdges` reroute every edge family at render time
— edges internal to the fold disappear, crossing edges re-anchor on the argument node, and
parallel reroutes **bundle** into one edge (uniform relation keeps its style and thickens with
count; mixed relations render neutral as "n relations" / legend "bundled relations"). Stance
edges therefore read as a single claim↔argument link while collapsed. Links dragged from the
argument node resolve to its **real claim component** (`resolveCanvasId`) before hitting the LINK
operation, so the log never references presentation ids. Collapse animates members into the
anchor before folding; expand (button, context menu, or double-click) reverses it — members glide
back out to their remembered layout, shifted by however far the argument node was dragged
(`originX/originY` delta). The node hovers as a whole argument (`hoveredArgument`), selects as
its argument, offers the single-argument operations, and "Remove argument" deletes the folded
members (logged DELETEs) before dropping the entry.

The **minimap** draws every node in one muted ink (themes in primary) — kind is a shape channel and
shapes do not survive at minimap scale. Pills must **not** use
`overflow-hidden` on their root — it clips the `ConnectHandles` and kills their hit area (the
accent bar is rounded instead). `PANEL_TITLE_CLASS` (`lib/constants.ts`) standardizes panel
titles.

### Claim chains

(`ClaimBar.tsx`, `chain.ts`, `chain-sync.ts`, `useChainSync.ts`, stats in `claim-stats.ts`.)
The add-node menu's Claim item authors an empty `ClaimPill` (edited in place); **Marshal evidence**
(pill button or context menu) runs the `evidence` op with `materializeChain`, and **lays out the
returned evidence chain** — the top supporting/opposing corpus **components** (`selectChainPieces`
→ `buildChainInputs`, capped 5/4) drop in as an evidence column beside the claim, each
materialized as **its own Toulmin kind**: a retrieved rebuttal lands as a red rebuttal pill, a
ground as a teal grounds pill. `buildComponentResolver` resolves `piece.component_id` against the
corpus graph (falling back to the argument's claim for pieces saved before the component
migration), so the pill is the real corpus component — which means `structuralEdges` immediately
draws it to its own claim and the analyst sees the source argument's structure, not just a
verdict (R5). Each
`ClaimPill` shows its live `+n / −m` tally, and once ≥2 claims have verdicts the **leading claim**
carries a crown + lead (`leadingClaim` in `claim-stats.ts`; suppressed while any claim op is
running, on a tie, or when no claim is net-supported). Authoring a claim focuses the
camera on the new pill,
and chain materialization refits the view to the claims + their evidence column + result card
(`fitView` in `materializeChains`) so the payoff is always on screen.

**Competing claims** (Heuer's ACH) are first-class: keep adding claims, and the canvas becomes a
bipartite picture — claims stack down one column (`nextClaimPosition`, so chains never land on top
of each other) while their evidence accumulates in a **single shared column** (`buildChainInputs`
skips evidence already on canvas and appends new pills below the column's bottom, so a claim that
shares evidence just grows another stance edge to the same pill). **Compare** (`weigh`, enabled at
≥2 claims) weighs them all against one shared pool and materializes a chain for every claim,
including ones never tested individually. The ACH matrix (`WeighMatrix`, `weigh-matrix.ts`) has
**one row per component**, badged with its Toulmin role (`RoleBadge`) and sorted by diagnosticity —
which is what ACH means by an evidence row, and why two components of one argument can occupy
opposite rows.

Stance edges are **derived, not asserted**: they are computed from the result payload, not stored
in the graph, so they render dashed to distinguish them from structural and authored links. Each
attaches to the evidence component's own pill (`nodesByComponent` in `edges.ts`) rather than
fanning out across every pill of its argument. Result cards are placed by `placeResultNode`, which
cascades them down their column so tall cards never overlap.

**Curating the chain reweighs it**: `useChainSync` diffs pill presence and analyst-drawn links per
result, then `applyCuration` translates each transition into a stance mutation — removing a pill
sets its evidence aside (`stance→neutral`, remembering `prior_stance`), re-adding restores it, an
authored link to a claim pill **overrides** the LLM stance (`LINK_STANCE`, adding a piece if the
argument was outside the pool), and deleting the link reverts it. The result is debounced through
the existing pure `POST /corpora/{id}/hypothesis/reweigh` (no LLM) and written back onto the
payload, so the tally, cards, stance edges and the substrate lens all move together. Set-aside
pieces are kept in a `neutral` bucket on the payload so the cards and a later reweigh can still see
them. The **"Themes changed" retest chip** is mode-aware (`retestOperation` in `claim-stats.ts`): if
any stale claim was last tested via `weigh`, it re-runs one Compare over all claims (keeping the
shared-pool ACH comparison) instead of N individual `evidence` runs.

### Node glyphs

(`glyphs.tsx`.) Pills carry information scent before you read them.
`ClaimPill` shows a support tier + `+n / −m` stance tally (a large tally at min zoom, a
counter-scaled `SupportTally` medallion at overview zoom); `ToulminPill` shows a lens
`StanceChip` and analyst theme tags; `NotePill` shows a `↑n ↓m` impact chip. There is **no
six-mark argument fingerprint** on any pill at any zoom tier — it was removed as clutter, and the
one thing it carried that nothing else did, "this argument has more components off-canvas", is now
the pill's `+n more` button. `ResultNode` at min
zoom renders payload-aware summaries (tally, `ClaimTallies`, impact counts) instead of text. All
glyphs carry `title`/`aria-label` so identity is never encoded by color alone.

### Shape vocabulary

(`lib/shapes.ts` + `components/KindMark.tsx`.) **Shape is the node channel, color is the relation
channel.** Every Toulmin kind has one mark, used identically in the workspace pills, the semantic-
zoom glyphs, the four substrate panels, phantoms, tooltips, legends and the
add-node/edge-drop menus:

| Component | Mark | Reading |
| --------- | ---- | ------- |
| Claim     | circle             | the assertion, the focal point |
| Grounds   | square             | the footing it stands on |
| Warrant   | triangle           | the inferential bridge lifting grounds → claim |
| Backing   | diamond            | grounds' square rotated — it stands under the *warrant* |
| Qualifier | bar                | a hedge/level on the claim |
| Rebuttal  | inverted triangle  | the warrant inverted — force against the claim |

All marks render in **one ink** (`MARK_INK`) — a second hue would re-introduce the redundant colour
channel the shapes replaced. Geometry is equal-area (a triangle and a circle carry the same visual
weight) and lives in one place: `markPath` for SVG, `traceMark` for the substrate canvas, both fitted
to a box by `markRadius`. Color on the workbench canvas is reserved for **authored/relation edges**
(`RELATION_STYLES`), **computed stance** (green/red), and assessment status; on the substrate it is
reserved for whichever attribute the analyst binds to the color channel (default **None**). There is
**no kind legend** — each substrate panel prints the marks of the kinds it holds beside its title
(`ProjectionPanel`, from `config.componentTypes`), and the workbench needs none because a pill always
shows its own mark. The LLM result cards use the same marks (`RoleBadge`, `ComponentTag`, `HandleChip`,
`CiteBadge`, candidate rows, gap/trace/compare tags), so a component reads identically in a card, on a
pill, and as a point. **Inside a card, color means one of two things only: evidential stance
(support-green / attack-red — tallies, meters, stance chips, for/against, the leading-claim
highlight) or an ordinal status ramp (robustness Supported/Thin/Exposed, validation). Component kind,
weakness category, gap type, diagnosticity, and card-title accents are neutral or shape** — a kind hue
on any of those reads as the redundant channel the shapes replaced (e.g. a red "counter" chip on the
weakness card looked like a rebuttal-colored node).

### Edge encoding

(`edges.ts` → `WorkspaceEdge.tsx`, legend in `EdgeLegend.tsx`.) Four edge families rendered by one
custom bezier edge with arrowheads and hover label chips. **Structural** edges style by
`ToulminEdgeType` (grounds teal, warrant amber, backing green, rebuttal red; dashed for indirect
relations like UNDERMINES/CORROBORATES/REPLICATES/REFINES, faint for SIMILAR). They are derived from the
backend graph, which guarantees **a component's structural edge never leaves its own argument** —
see `docs/formalism.md`; the workbench relies on it, since "Add with context" materializes exactly
one argument and drops any edge whose endpoint is off-canvas. **Stance** edges derive
from evidence/weigh/impact payloads — corpus pill → authored claim (weigh/evidence) or note →
corpus claim (impact), green/red, fixed width, latest result wins per pair.
**Provenance** edges (pill ⇢ result node) stay dashed/muted, animated while running. **Authored**
edges are analyst-drawn: every pill exposes `ConnectHandles` (a colored source knob on the right,
subtle target on the left, revealed on hover, styled via `.gw-conn*` in `styles/index.css`); the
canvas runs `connectionMode: loose`, so a drag can start from **either** handle and drop on
either. Dragging calls `onConnect` → `workspace-store.connectNodes`, storing a `ManualEdge` whose
relation is guessed from the endpoints' component types (`inferRelation`).

**Dropping a connection on empty canvas** opens `EdgeDropMenu` (`onConnectEnd`) at the drop
point instead of discarding the gesture. The gesture means *"I want to add something here"*, so
the menu is **strictly additive** — two groups, nothing else. Operations, assess, and
marshal-evidence/trace-impact deliberately do **not** appear: they belong to right-clicking a node
(`WorkspaceNodeContextMenu`), which is where they still live.

The first group **previews the dragged-from node's real neighbours in the corpus**, so an analyst
can pull existing structure onto the canvas instead of only authoring new pills.
`dropCorpusOptions` (`edge-drop.ts`, tested) walks the argument graph's edges **incident on the
source component** — nothing else is ever listed — drops anything already on the canvas, and
returns each neighbour with the relation and direction **the corpus actually records**, never an
inferred one. Rows show the kind mark, kind label, relation tag (with a `←` when the corpus edge
points *at* the source) and a two-line text preview; same-argument neighbours sort first and the
group scrolls. Picking one is a plain **MATERIALIZE at the drop point** (`addComponentAt`) and
nothing else — `structuralEdges` already renders the extracted relation as soon as both endpoints
are on the canvas, so authoring a `ManualEdge` here would duplicate it. Authored pills carry an
`authored:` component id that is absent from the graph, so they naturally get no corpus rows.

The second group is the grammar-derived authoring list: `dropAuthorOptions` (`edge-drop.ts`,
tested) walks `AUTHORED_KIND_DEFS` (`authored-kinds.ts`, shared with `QuickAddPanel`) and keeps
each kind whose link to the dragged-from node is admissible, preferring the drag direction and
falling back to the reverse — picking one authors an **empty** component at the drop point
(AUTHOR) and links it (LINK). The empty pill opens straight into its editor, where the draft
assist below picks up.

**All workspace edges are floating**: `WorkspaceEdge` ignores the pinned handle coordinates and
computes side anchors from the endpoint nodes' measured bounds (`useInternalNode` +
`floatingAnchors`) — an edge always leaves/enters on the geometrically sensible side, so layout
never produces wrap-around arcs.

Authored links are always visible (never dimmed) and right-clicking one opens `WorkspaceEdgeMenu`
to relabel the relation (`AUTHORED_RELATIONS`) or delete it (`removeEdge`); removing a node drops
its edges. Hovering an argument anywhere dims unrelated non-persistent edges (`hoveredArgumentId`
read inside the edge component, so the edge array is not rebuilt). The bottom-center legend shows
only encodings present on canvas (`edgeLegendEntries`). Authored links are **mirrored onto the
substrate**: `ManualEdgeOverlay` (`computeManualCrossEdges` in `cross-space-edges.ts`) resolves
each endpoint to its corpus projected node or authored phantom diamond and draws the
relation-colored, arrowheaded edge across the 2×2 panels, tracking each panel's zoom/pan like the
derived cross-space edges.

### ACH matrix

(`WeighMatrix.tsx`, pure logic + diagnosticity in `weigh-matrix.ts`.) The weigh card defaults to
an evidence × hypothesis matrix (Heuer's Analysis of Competing Hypotheses) — rows sorted by
**diagnosticity** (2 = supports one claim while opposing another, amber ◆), flat stance cells
(+/−/·) that click-to-cycle through the existing reweigh endpoint; a toggle switches to the
ranked leaderboard. Weigh result nodes render wide (520px) to fit the matrix. Corpus claim pills offer **Test as claim** in the context menu, promoting them to
authored claims so data-defined and human-defined hypotheses compete in the same weigh.

### Balance view

(`features/workspace/balance/`: `basin.ts`, `apply.ts`, `BalanceOverlay.tsx`, both pure modules
tested.) A canvas **presentation mode** (Scale toggle in the controls) for testing support
spatially. Each authored claim that has a weigh/evidence result becomes a **center**: `BalanceOverlay`
(rendered in a React-Flow `ViewportPortal`, so it tracks pan/zoom) draws a **support/oppose basin**
(green upper zone, red lower zone within a capture radius) and a **tally field** — a soft
ring whose radius grows with the amount of bearing evidence and whose color follows the tally
(green if support leads, red if opposing leads, amber if contested), so a center visibly swells,
shrinks, and shifts hue as evidence moves. Dragging an evidence pill (`grounds`/`backing`) resolves through
`basin.ts::resolveDrop` → `resolveAction`: above the nearest center → support, below → oppose; the
horizontal **deadzone** through the center (masked while dragging) is an aborted gesture — nothing
changes; dropping **outside every basin withdraws the evidence only when the drag started inside
one** (drag out = deliberate removal), so plain repositioning never touches stances. On an assign
or withdraw, `apply.ts::balanceResultPayload` re-stances the piece with **single-assignment** semantics —
the target claim gets support/attack, and the same evidence is **set aside for every other claim** (so
dragging "records" from the _Yes_ center to the _No_ center moves its support: Yes falls, No rises).
The whole change runs through the **existing** curation path — `applyCuration` → pure
`reweigh` → `curateResult`, which diffs the payloads into **OVERRIDE/SET_ASIDE** log records — so a
Balance drop is tallied and logged identically to drawing an authored evidence→claim link, and P2/P3
hold (tested in `balance/__tests__/apply.test.ts`). Stance is **discrete** (support/attack/neutral);
proximity never sets a continuous weight, and no numeric field is displayed. Positions stay unlogged
presentation; only the stance change is an operation.

### Assessments

`workspace-store.assessments` maps componentId → confirmed/questioned/rejected (persisted, cleared
on node removal). Set via the pill context menu's compact **Assess** chip row (`ASSESSMENT_STYLES`
in `assessments.ts`) — with a multi-selection the chips apply to every selected pill; pills
show a shield glyph at all zoom tiers and rejected pills desaturate. Included in the export
working set.

### Export

(`export.ts` + `ExportMenu.tsx` in the canvas controls.) `buildBrief` compiles the workspace into
a **use-case-framed brief** (`briefFrame`: intelligence → "Intelligence assessment"/"Key
judgments" with confidence-graded verdicts, science → "Review synthesis", policy → "Policy brief";
default "Analyst brief") — claims ranked by tally margin with a categorical verdict + `+n / −m`
tally + the analyst's recorded verdict, stance tables, the analyst **themes** that shaped
retrieval, analyst evidence notes with traced impact, findings with `[A1.W]` handles resolved to
shared GFM footnotes, the assessed working set, and an **"Appendix — derivation log"** serializing
`Workspace.log` (actor + operation per row — the formalism's "report as serialization of the
log", P2). Ships as Markdown download, print-ready HTML report (same Markdown rendered via
`renderToStaticMarkup` + ReactMarkdown into a styled window), or PNG canvas snapshot. The menu
portals to `document.body` — dropdowns inside React Flow panels get hit-tested behind the pane.

## Substrate (`features/projection-view/`)

The 2×2 semantic scatterplots, rendered **relative to the analyst's active inquiry**, not just as
an overview:

- **Configurable encoding (grammar of graphics)** (`attributes.ts`, `layout.ts::encodePanel`,
  `AxisControls.tsx`, per-panel `panelEncodings` in `stores/ui-store.ts`, all pure + tested in
  `__tests__/attributes.test.ts`): each panel is a re-bindable view over the typed graph — the
  paper's Vega-Lite analogy (formalism §4) made literal. `attributes.ts` is the registry of
  encodable node attributes (`{ id, label, kind: semantic|categorical|ordinal|temporal, spaces,
accessor, domainOrder }`): semantic X/Y (the default projection), component **subtype**,
  **validation status**, rebuttal **addressed**, **qualifier strength**, **backing source**,
  **document**, **topic**, **time** (`valid_from`), and **stance** (lens-derived). No LLM confidence
  is ever an attribute. `projectNodes` now emits the raw `semanticX/semanticY` plus every attribute;
  `encodePanel(nodes, encoding, ctx)` runs `buildScale` per axis (semantic → clamp; temporal →
  min–max; categorical/ordinal → evenly-spaced ordered bands) and writes `n.x/n.y`, so **everything
  downstream — canvas draw, brushing, hulls, labels, cross-space edges, phantoms — re-plots for
  free** because it all reads normalized `n.x/n.y`. The X (`↔`) / Y (`↕`) axis titles are clickable
  dropdowns; a per-panel **Color by** control — **None (default: shape only)** plus any attribute
  (`buildColorScale`: categorical palette, ordinal/temporal ramp, stance red/amber/green) — paints
  nodes and renders a **legend**, and **clicking a
  legend swatch filters** the panel to that category (this is the attribute filter — any encodable
  attribute is filterable through it). Encodings persist per panel (localStorage). The active color
  encoding is **mirrored onto corpus workbench pills** as a small swatch (`bridge.ts::useBridgeColors`
  → `ToulminPill` `bridgeColor`) so a node reads identically in both panels — the visual bridge.
  Encoding is pure presentation: it never mutates the graph, the op log, or selection, and resets on
  corpus switch. (Backend: `qualifier_strength`/`backing_source` are now on the argument-graph node,
  `entities.py` + `repositories/views/argument_graph.py`, additive, no migration.)
- **Panel composition pill** (`PanelCompositionPill.tsx` + pure `composition.ts`): each panel's
  header count pill opens on hover into a subtype breakdown for that space (claims by `claimType`,
  evidence by `groundsType` + backing, warrants by `warrantType`, qualifiers by qualifier vs
  rebuttal-`addressed`; `facetOf`), bar-charted and doc-counted. Clicking a row sets a **per-panel
  filter** (`PanelFilter`) that ghosts non-matching nodes (`facetKeyOf` short-circuits `styleFor`);
  the pill then reads `n/total` and clears on click. Filter is local presentation — it is cleared
  on corpus switch (`resetKey`) and when the stance lens takes the header (`lensStances`), and does
  not touch selection, edges, or the op log.
- **Phantom projection**: every authored node kind is semantically located inside the matching
  panel (claim→Claim Space, grounds/backing→Evidence Space, warrant→Warrant Space,
  qualifier/rebuttal→Qualifier & Rebuttal Space; `LOCATE_KIND` in `phantoms.ts` maps the display
  kind to the backend's five locate kinds) via `POST /corpora/{id}/substrate/locate`
  (`services/substrate.py`: embed the authored text → Qdrant nearest neighbors → place at the
  **softmax-weighted centroid** of those neighbors' frozen UMAP projection coords, resolved through
  the single `component_points` lookup in `repositories/substrate.py`). Every kind is now located
  **against its own kind** (`COMPONENT_TYPES_BY_KIND`: claim→claim, evidence→grounds+backing,
  warrant→warrant, qualifier→qualifier, rebuttal→rebuttal), because all six kinds are vector-indexed
  — so an authored rebuttal is placed among real rebuttals rather than, as before, among the
  components of arguments whose _claims_ happened to match. That old argument proxy is why an
  authored evidence note could land in Evidence Space at coordinates derived from claim similarity,
  and why its hover spokes pointed at components that were not even in the panel. The softmax
  (`_SOFTMAX_TEMP`, sharpened relative to the top hit)
  makes the phantom **snap to its genuinely-nearest cluster** instead of the mean of a spread — a
  plain linear centroid collapsed every phantom to the cloud's center (all placements landed ~(0.33,
  0.55) regardless of topic). Drawn as dashed diamonds (`phantoms.ts`, `usePhantoms`). The
  connection spokes are the **salient nearest neighbors only** (`salient_neighbors`: always the top
  hit, plus others within `_NEIGHBOR_REL_BAND` of it and above `_NEIGHBOR_ABS_FLOOR`), so a phantom
  links to the 1–2 corpus components it actually resembles rather than a fan of low-similarity
  noise. Hovering a phantom (or its workspace pill — linked via
  `selection-store.hoveredWorkspaceNodeId`) shows `PhantomTooltip` ("your claim · not in the corpus",
  then "Nearest in corpus — why it sits here"); clicking selects the neighbors.
  Placement/connection math is pure + tested (`apps/api/tests/test_substrate.py`).
- **Four line meanings, four encodings.** The substrate draws relations of four different
  provenances and they must never be confused:
  **argument structure** (`CrossSpaceEdgeOverlay`, `family: "structure"`) solid, one muted ink,
  gently arced — how a component supports its claim inside one argument, and always a line
  *between* panels; **corpus relation** (same overlay, `family: "relation"`) dashed, thin, one
  muted ink, strongly arced — the cross-argument
  `CORPUS_RELATIONS` (`CORROBORATES`/`REPLICATES`/`REFINES`/`CONTENDS`/`SIMILAR`), which by the
  grammar's `ADMISSIBLE` table are claim↔claim (plus warrant↔warrant `SIMILAR`) and therefore land
  *inside* a single panel. The split that matters is provenance — a within-panel **dashed arc** is a
  corpus relation, a cross-panel **solid line** is argument structure — carried by dash + arc + arena,
  never by kind hue (reusing `RELATION_STYLES`' green/red here collided with the stance meaning of
  those colors, so the substrate corpus edges are neutral; the specific relation is named on hover in
  the `RelationLegend`). `family` comes from
  `isCorpusRelation` (`lib/grammar.ts`) over the generated `CORPUS_RELATIONS`, so the classification
  follows `grammar.py` and cannot drift.
  Then **authored** (`ManualEdgeOverlay`) solid, relation-colored, arrowheaded — what the
  analyst drew; **computed stance** (`StanceEdgeOverlay`, `stance-edges.ts` + `computeStanceCrossEdges`)
  **dashed**, green/red, width ∝ |Δ| — how the current verdict says a component bears on an authored
  claim, derived from the result payload and stored nowhere; and the phantom's **placement spokes**,
  now **dotted** and faint, which are not a relation at all but the similarity that positioned it.
  A contextual `RelationLegend` (bottom-center, only while a hover is drawing lines) names the ones
  currently on screen — including one entry per corpus-relation kind actually drawn, which is why
  `computeProjectedEdges` runs in `ProjectionView` and the overlay takes the finished edges.
  `ProjectionSettings` carries **Show edges** and, nested under it, **Claim relations**
  (`ui-store.showCorpusRelations`, persisted) — the corpus-relation family is dense enough inside one
  panel that it must be dismissable on its own. The toggle filters `data.edges` (via
  `isCorpusRelation`) into the single `graphEdges` memo that feeds **both** `adjacency` and the
  projection, so hiding the kind also stops its endpoints lighting up under "+1 hop" and on hover —
  a lit node with no line to explain it is exactly the confusion the split was meant to remove. This
  differs from `showEdges`, which is display only: turning every line off must not strip the
  neighbors the analyst selected by. Stance edges are scoped to the **hovered** authored claim
  (`relationsForPhantom`) — drawing the whole pool at once is what drowned the panels before — and
  once a claim is grounded its placement spokes are suppressed (`groundedPhantomIds`), so a phantom
  shows _why it sits here_ before it is tested and _what bears on it_ after. Pure logic tested in
  `projection-view/__tests__/stance-edges.test.ts`.
- **Semantic grouping** (`groups.ts`, `hull.ts`, both pure + tested): brushing ≥2 nodes **within
  one space** offers "Group as theme" — a `SemanticGroup` (persisted in `workspace-store`)
  auto-labelled from the dominant topic cluster. Members are wrapped in a rounded convex hull with
  a label chip: click selects the members, double-click renames, an explicit **× button** beside
  the label dissolves the theme, and **right-click anywhere inside the bubble opens
  `ThemeContextMenu`** (select members · rename · add theme to workspace · add members to
  workspace · dissolve). The substrate deliberately does **not** edit interpretations — a theme is
  interpreted only after the analyst commits it to the canvas. Geometry lives in `hull.ts` as a
  **`HullRegion`** (Andrew's monotone chain → centroid-expanded; degenerate member sets render as
  circles) that drives _both_ painting (`regionPath` — quadratic smoothing) and hit-testing
  (`regionContains` — ray casting / radius), so what you see is exactly what you can click. The
  hull `<path>` keeps `pointerEvents: "none"` — capturing the mouse there would kill brushing
  inside a theme — and the panel instead hit-tests the region in its own `handleContextMenu` /
  `handleMouseMove`. **Precedence:** an active brush wins, then a node under the cursor (its menu
  is more specific), then the enclosing hull; overlapping hulls resolve to the **smallest by
  `regionArea`** so a nested theme stays reachable. The label chip additionally carries a
  **transparent hit rect** — SVG `<text>` hit-tests per glyph, so clicks between letters used to
  miss — and its position is **clamped inside the plot rect**, since a hull touching the panel top
  otherwise drew its label into the clip region where it was invisible and unclickable.
  **Dwelling** inside a hull for `GIST_DWELL_MS` (1.4 s) opens `RegionGistTooltip`: one LLM-written
  line saying what those nodes are collectively about, so a bubble can be read without selecting it.
  **Any bounding box around nodes counts**, not just a committed theme — `gistRegionAt` resolves the
  hull first and falls back to a **resting brush rectangle** (≥2 nodes, labelled "Selection"), which
  is the cheap path: drag a box, hover it, learn what is in there, with nothing to commit or undo.
  The tooltip renders the instant the dwell fires and shows **"Summarizing…"** while the call is in
  flight — it must never wait for generation before appearing, since a local model can take seconds.
  The dwell is a **pointer-settling** timer (`trackGistDwell`), armed while the cursor is inside the
  hull region and re-armed only when it travels more than `GIST_MOVE_TOLERANCE` (8 px) — so hand
  jitter does not restart it, and stepping to the next node does. It is deliberately **not** gated
  on "nothing else is hovered": hovering the box must produce the summary, and in a dense theme
  every pixel is within the 14 px node radius, so a node-hover gate made the feature unreachable
  exactly where it is most useful. Precedence is resolved the other way instead — the node tooltip
  shows instantly and is **suppressed once the gist is up** (`nodeTooltipVisible` requires
  `gistTooltip === null`), so lingering trades the component for the cluster and moving trades it
  back. Only a phantom tooltip blocks arming, and a drag/pan is rejected on `gestureRef` when the
  timer *fires* rather than when it is armed. Two states must **never** block it, because both are
  true in the moment the analyst has just drawn a bubble and wants to know what is in it:
  a **resting brush** (`Group as theme` leaves the rectangle on the panel) and **`suppressTooltip`**
  (`litNodeIds.size > 0 && showEdges` — true whenever anything is selected, and creating a theme
  selects its members). Panning and zooming clear the dwell outright. `POST /gist` (`agents/gist.py`, `clean_gist` tested) takes the
  theme label + its members' texts and returns one sentence, capped at 16 words and 140 chars;
  a failure is a 502 and the tooltip reads "Summary unavailable" rather than inventing one. The
  answer is cached per theme + member set (`useThemeGist`, `staleTime: Infinity`), so re-hovering is
  free and only a membership or rename change re-asks. Off by way of **Theme summary** in
  `ProjectionSettings` (`ui-store.showThemeGist`, persisted), which sits beside **Node tooltip**
  (`showNodeTooltip`) — the same panel gates both hover surfaces, and disabling node tooltips also
  stops them blocking the dwell. All three tooltips share `placeTooltip` (`tooltip-placement.ts`,
  pure + tested): flip-then-clamp against the viewport.
  Themes are **reasoning objects, not just selections**: each carries an analyst `interpretation`
  (free text, written **only on the `ThemePill`** — double-click it), can be dropped onto the
  workspace as a `ThemePill` (persisted in `themeNodes`, id `theme:<groupId>` via
  `themeNodeId`/`groupIdFromNode`, laid out in their own column left of the evidence column by
  `theme-layout.ts` so the board reads theme → evidence → claim), and can be **linked** to pills
  or to other themes with `ConnectHandles`. `inferRelation` covers the theme cases (theme↔theme =
  CORROBORATES, theme→component = GROUNDS_FOR, component→theme = MEMBER_OF), all relabelable via
  `WorkspaceEdgeMenu`; `buildWorkspaceEdges` takes `themeNodeIds` and resolves endpoints from both
  pills and theme nodes (theme endpoints have a null `argumentId`). Authored links touching a
  theme are **mirrored onto the substrate** like any other: `computeThemeAnchors` (in
  `cross-space-edges.ts`) resolves `theme:<groupId>` to the **centroid of the theme's members in
  its own space panel**, which `computeManualCrossEdges` tries before phantoms and pills — so a
  theme→theme or theme→pill edge draws from inside one bubble to the other. A theme whose members
  are all filtered out of view yields no anchor and its edges are skipped. Hovering a `ThemePill`
  lights its members in the substrate via `setAgentHighlights`, and it shows live support/oppose
  counts from the active stance lens. A **claim-space** theme also offers **Summarize into a
  claim** (pill button + node menu): it runs the existing `claim` generate op over the theme's
  arguments, so the candidates are grounded in that theme's evidence rather than invented. The
  result streams into a `ResultNode` (with a dashed provenance edge back to the theme —
  `provenanceEdges` takes `themeNodeIds`), and `GenerateCard`'s "Test as claim" promotes a
  candidate into a real authored `ClaimPill` in the claim column (`nextClaimPosition`), ready to
  weigh against the corpus. Dissolving a theme removes its pill and every edge touching it;
  `removeThemeNode` only takes it off the canvas. Interpretations flow into the export brief.
  **The organization is signal, not decoration** — groups ride along on every agent request
  (`AgentRequest.semantic_groups`), where `run_hypothesis_operation` force-includes their members
  in the retrieval pool and tags each candidate with its theme for stance classification
  (`_organization_block` / `_tagged_candidates` in `agents/hypothesis.py`; the prompt is explicit
  that a theme informs but never decides a stance). **And the influence is visible**, or the
  feature may as well not exist: every evidence piece carries its `theme`, each payload carries a
  `themes` roll-up (`_theme_contributions`: how many arguments each theme pulled in and how they
  split for/against), the cards render a `ThemeStrip` ("Your themes shaped this — Semiconductors,
  12 pulled in, 4 support · 4 oppose") plus a `ThemeChip` on each row, and the `reasoning` SSE
  events are captured onto `WorkspaceResult.reasoning` and shown as a numbered trace on the
  `ResultNode`. Because grouping changes the evidence pool, each `WorkspaceResult` records the
  `matchSignature` it was computed under; when the analyst reorganizes, the claim bar surfaces a
  **"Themes changed"** retest chip rather than silently re-running the LLM. Group labels also
  appear as tags on workspace pills.
- **Stance lens** (`stores/lens-store.ts`): completing or selecting an evidence/weigh/impact
  result recolors the substrate by evidential role — supporting green, opposing red, mixed amber,
  rest dimmed — with per-panel `n support · m oppose` header counts and a dismissible lens chip.
  The lens is the **only** global substrate effect of a hypothesis op: completion deliberately
  does **not** select the retrieved arguments (auto-selection drew the full cross-space edge fan
  for the whole pool at once and drowned the panels). Cross-space edges appear only on hover
  (incident-focused) or explicit selection.
- **Bidirectional hover-linking** via `selection-store.hoveredArgumentId`: evidence rows in result
  cards and workspace pills light substrate nodes + cross-space edges; substrate hover rings the
  corresponding workspace pills (solid color ring + soft glow). A cross-panel component hover
  (workspace pill, reader passage, citation badge — `hoveredComponentId` /
  `citationHoverComponentId`) additionally drops a **locator marker** on the substrate point: an
  `animate-ping` halo, a crisp **shape-matched outline** of the component's mark, and a gist label chip
  (`crossHoverMarker` in `ProjectionPanel`), because the enlarged dot alone was too easy to miss
  in a dense scatter. The marker **portals to `document.body`** (fixed-positioned, label flips
  left/above near the panel edge) — the panel container is `overflow-hidden`, so anything rendered
  inside it clips at the plot boundary. The marker highlights **exactly the hovered component**,
  never its argument siblings — sibling emphasis made a single hover read as multiple hits.
- **Semantic-zoom labels** (`labels.ts::buildLabelLayout`, pure + tested): **all four panels label
  topic clusters** — a component inherits its argument's topic via `buildArgToCluster` +
  `computeCentroids` in `clusters.ts` (never component types, which told the user nothing). Labels
  are **pure text + member count** — no dot/swatch that could be mistaken for an unselectable data
  node. Group labels use a **short form** (head before ":", word-boundary truncation that never
  ends on a connector), font size ∝ member share, ≥2 members only, greedy collision placement by
  size, culled when their anchor pans out of view (never pinned to edges). Zooming past k≈1.9
  fades in **per-node text gists** (collision-avoided, lit/lens nodes first, flip to left
  placement at the right edge) while group labels fade to background; an empty zoomed view shows a
  "No points in view — double-click to reset" hint. The SVG layer (brush, labels, gists) is
  clipped to the plot rect, hover hit-testing ignores off-plot nodes, and phantom coords are
  clamped to the data margin.
- **Cross-space edge visibility** (`EdgeVisibility` in `cross-space-edges.ts`, tested): hovering a
  substrate point shows only edges **incident to that node**, and lights **exactly that node plus
  its graph neighbors** (`hoverAdjacentIds` in `ProjectionView`, passed to panels as
  `hoverLitNodeIds`) — lit-set and edge-set are the same adjacency, so a lit node always has a
  visible edge to the cursor. Argument-wide lighting previously made unconnected siblings light up
  with no edge, which read as a misalignment. The full argument fan appears only for explicit
  selections and for hover that originates outside the panels (reader passages, result-card rows,
  collapsed argument nodes). Edges track each panel's zoom/pan (`onTransformChange` →
  `panelTransforms` → `computeProjectedEdges`); endpoints panned out of a panel's viewport hide
  their edges.
- Panel titles show the kinds' marks + component counts; the brush/node context menu offers Add to
  workspace / Add with context and routes operations to the workspace. Highlighting keeps un-selected
  nodes visible (dimmed, not hidden) — see `styleFor` in `ProjectionPanel.tsx`.
- **Brushes across panels intersect, they don't union.** `syncBrushSelection` (`ProjectionView`)
  keeps a live brush per panel (`panelBrushesRef`) and reduces them by **argument**: one brush selects
  its arguments, a second brush in another panel **narrows** to the arguments present in both (e.g.
  claims in the top-left ∩ evidence in the top-right), and the highlighted components are those
  surviving arguments' brushed nodes across every panel. A single brush behaves as before; an empty
  intersection selects nothing rather than falling back to a union.
