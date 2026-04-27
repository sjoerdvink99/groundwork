# Workbench Refinement Plan

_Derived from `docs/scenarios.md`. Goal: make the workspace panel a true intent-driven
reasoning surface where every scenario has a first-class, grounded, legible path — and
where nothing on the canvas is a dead end._

The workbench is already strong on **S2 (compare/ACH)**, **S7 (locate)**, **S8 (impact)**,
and **S9 (export)**. This plan closes the weak scenarios and removes dead ends, in
priority order.

---

## P0 — Answer quality: turn "narration-only" operations into grounded cards

Two operations currently return prose with no structured result, which reads as low-effort
next to the ACH matrix and impact ledger. This is the most visible quality gap.

### R1 — Structured Summary (S1, DR1.1/1.2)
- **Backend** (`agents/operations.py`): `summarize` gains a payload — group the selected
  arguments by topic cluster, extract each theme's dominant claim(s) as handles, and the
  shared grounds / points of divergence. Deterministic assembly; the LLM narrates on top.
- **Frontend**: new `SummaryCard` — themes → key claims (citation badges) → "where they
  agree / diverge". Replaces the bare paragraph as the headline.
- **Payload**: `{ type: "summarize", themes: [{ label, claims: Handle[], divergence? }] }`.

### R2 — Candidate claims from evidence (S3, DR3.1–3.3)
- **Backend** (`agents/operations.py` `CLAIM`): generate structured candidate claims
  grounded in the selected grounds/backing via a constrained LLM call (reuse the
  generator's `propose_component` schema), each with `text`, supporting `argument_ids`
  (handles), a licensing `warrant` gist, and a coverage score. Emit a `generate` payload.
- **Frontend**: wire the existing `GenerateCard` into the workspace result flow (it is
  currently orphaned — nothing produces `type: "generate"`). Add a **"Test as claim"**
  action on each candidate → `addAuthored("claim", text)` → ready to weigh.

---

## P1 — Unify the "weakness" and "what-if" stories

### R3 — Weakest-link view (S6, DR6.1/6.2)
- Combine the three existing server computations — `compute_gaps`, `structural_robustness`
  (fragile arguments), `adversarial_counters` — into one ranked **vulnerability** payload per
  argument: each row = {kind: gap | linchpin | counter, rank, handle, next_action}.
- **Frontend**: `WeaknessCard` — one ranked list; each row's next action reuses an existing
  operation (complete gap, open load-bearing component, add counter-evidence).
- Reuses `OperationType.STABILITY`/`GAP`; exposed as a single context-menu item
  "Find weaknesses" that runs the combined analysis.

### R4 — Frame set-aside as what-if (S5, DR5.1–5.3)
- The evidence/weigh **set-aside** (stance → neutral) already re-tallies live via
  the reweigh endpoint — this _is_ "remove evidence, see the effect." Make it legible:
  - Label the set-aside column action "Set aside (what-if)" and show the `+n / −m` tally
    move as the item is withdrawn. No numeric strength or per-item contribution is shown.

---

## P2 — Validation as a first-class verdict (S4)

### R5 — Record a standing verdict from a grounding result
- On `EvidenceCard`, add **Confirm / Question / Reject** that writes a
  `workspace.assessment` keyed to the claim, so a grounding result becomes a durable
  judgement (already modelled; today only reachable from a pill's context menu).
- Corpus claim pills keep **"Test as claim"**; ensure the resulting verdict can be recorded
  back onto the originating component.

---

## Deletions & dead-end fixes (DP5)

- **GapCard "Complete" button** dispatches to the assistant-drawer agent store
  (`useAgentStore.dispatch`), which does nothing when the drawer is closed — i.e. inside a
  workspace result node it is a silent dead end. Re-route it through
  `workspace-store.requestOperation("complete", …)` so it materialises a result node, or
  remove it. **Fix, don't leave dead.**
- **Orphaned `generate` payload / `GenerateCard`**: currently unreachable. R2 wires it in;
  if R2 is deferred, the type + card should be deleted rather than left orphaned.
- **`WorkspaceToolbar.tsx`** — already removed (operations moved to the node context menu).
  Confirm no imports remain.
- Audit `RebuttalCard`/`GenerateCard` "add to workspace" affordances for consistency with
  the CiteBadge model (hover-to-locate, click-to-inspect) so all result rows behave alike.

---

## Non-goals for this iteration

- A natural-language "inquiry bar" over the whole workbench (DP1 in full) — valuable, but a
  large new routing surface; the context-menu operations plus authored claims already cover
  intent. Revisit after P0/P1 land.
- Re-layout of the three-column shell. The column model works; the work is inside the
  workspace panel.

---

## Sequencing

1. **P0 (R1, R2)** + dead-end fixes — biggest visible quality jump, mostly additive.
2. **P1 (R3, R4)** — unifies weakness/what-if, high analyst value.
3. **P2 (R5)** — closes the validation loop.
