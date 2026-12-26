# Reproducing the medicine teaser by hand

Every button name below is the element's real `title` attribute, so you can hover to confirm you
have the right control. Do the steps in this order — several of them undo each other if reordered.

## 0. Preconditions

- Stack running: `make infra` + `make dev`. Web on `http://localhost:5173`, API on `:8000`.
- Immunology corpus loaded: `240789f7-0e29-46f3-8372-582638b4275c` (6 documents, 194 arguments).
  Check with `curl -s localhost:8000/api/v1/corpora | python3 -m json.tool`.
- Qdrant holds the vectors: `curl -s localhost:6333/collections/groundwork_components` should report
  `points_count: 5468`. If evidence gathering returns "No related evidence was found" in ~3 s, the
  vectors are missing — backfill before continuing.
- **Both LLM slots on the env default `llama3.1:8b`.** Check `curl -s localhost:8000/api/v1/llm-session`;
  both `extraction` and `workbench` should read `"provider":"local"`, `"model":"llama3.1:8b"`. A
  different workbench model gives a different tally and the figure will not match the prose.
- Open `http://localhost:5173/corpus/240789f7-0e29-46f3-8372-582638b4275c`.

## 1. Window

Set the browser window first. Pane widths are remembered after a reload.

Shoot wide and downscale; do not shrink the window to fit the column. 1920x1200 at 100% page zoom is
the practical minimum, 2560x1440 is better. Use a screenshot tool that captures at device pixel
ratio 2 or 3.

## 2. Clear the canvas

Bottom-left canvas controls, rightmost icon (trash), title **`Clear canvas`**.
There is no confirmation. Undo brings the work back until you reload the page.

## 3. Author the claim

1. Bottom-left canvas controls, **leftmost** icon, title **`Add node`**.
2. In the popover choose **`Claim`** (first entry, circle mark).
3. Click into the textarea, placeholder **`State a claim to test against the corpus…`**.
4. Type this **exactly** — punctuation changes which evidence comes back:

   ```
   Redesigned IL-2 improves patient outcomes when added to an existing immunotherapy drug
   ```

5. Commit with **Cmd+Enter** (or Ctrl+Enter).

## 4. Gather evidence

Click **`Find evidence`** on the claim pill. Takes ~60 s on `llama3.1:8b`.

**Checkpoint — do not continue unless all of these match:**

| What | Expected |
| ---- | -------- |
| Claim pill tally | **`+16 / −4`** |
| Card step 1 | `Found 23 components to judge (8 grounds, 5 backing, 4 rebuttal, 6 claim) in 17 arguments` |
| Card | `SUPPORTING 16`, `OPPOSING 4` |

If the tally differs, the workbench model is not `llama3.1:8b`. Retrieval is deterministic; stance
classification is not, so **capture everything from this one run** and do not re-run afterwards.

## 5. Expand the trial's argument

Find the pill reading **`Further assessment is needed to determine if the lack of enhanced
efficacy…`** (a REBUTTAL, the trial's opposing piece). Click its **`+ 11 more`** button — full title
`Show argument structure. Places the 11 other components of this argument on the canvas`.

This is what puts the trial's own verdict on the canvas. Afterwards you should see, among others:

- CLAIM — `BEMPEG plus NIVO combination therapy does not provide additional clinical benefit…`
- GROUNDS — `The phase III PIVOT IO 001 study did not meet its primary endpoints of ORR, PFS, or OS…`
- GROUNDS — `The PIVOT IO 001 study results indicate no enhanced efficacy…`
- WARRANT — `The absence of new safety signals and the presence of higher adverse events…`

Then click **`Tidy layout: arrange nodes by argument structure`**. Node count lands at **22** and
the tally must still read **`+16 / −4`**.

> **Never delete pills to tidy the graph.** Removing an evidence pill is a `SET_ASIDE` operation and
> re-tallies the claim — dropping the `A1.B1` backing takes it to `+15 / −4`, and the figure then
> contradicts the paper. Only the three QUALIFIER pills are inert, and they are not worth the risk.

## 6. Colour the substrate by document

Each of the four substrate panels has its own colour chip, initially reading **`None`**, title
**`Color by: None`**. CLAIMS and EVIDENCE have theirs at the panel's **top right**; WARRANTS and
QUALIFIERS & REBUTTALS at the **bottom right**.

For **each of the four**: click the chip → choose **`Document`** from the menu (options are
`None (default)`, `Type`, `Document`, `Topic`, `Time`).

Confirm all four chips now read `Document` and each panel shows a six-entry legend.

## 7. Widen the workspace

This is the step that fixes a cramped workbench pane. Drag the vertical **resize handles** between
panes:

| Pane | Default | Draggable range | Notes |
| ---- | ------- | --------------- | ----- |
| Sources | 300 px | **240–460** | Also collapsible to a 45 px rail via `Collapse sources panel`, but that hides the reader |
| Substrate | 560 px | **380–860** | |
| Workspace | remainder | — | `flex-1`, takes whatever is left |

Workspace width = window − sources − substrate. Some combinations:

| Window | Sources | Substrate | Workspace |
| ------ | ------- | --------- | --------- |
| 1600 | 300 | 560 | 740 (what the current figure used — too narrow, your complaint) |
| 1920 | 240 | 380 | **1300** |
| 2560 | 300 | 560 | 1700 |
| 2560 | 240 | 380 | 1940 |

Recommended: **1920 window, sources 240, substrate 380** — the reader stays visible and the
workspace roughly doubles. Substrate panels get cramped at 380; trade against how readable you need
them.

## 8. Frame the canvas

1. Click **`Fit view`** — this drops to the glyph tier where pills are unreadable, which is expected.
2. Click **`Zoom in`** repeatedly (each click is 1.2×).

**Stop when the `Find evidence` card shows its `SUPPORTING 16` list.** That list appears only at
canvas zoom **≥ 0.65** and is the reliable signal — the number of clicks depends on your pane widths,
so do not count clicks. Below 0.65 the card collapses to a one-line headline.

To read the zoom exactly, paste in the devtools console:

```js
getComputedStyle(document.querySelector('.react-flow__viewport')).transform
// → "matrix(0.647, 0, 0, 0.647, …)"  ← first number is the zoom
```

3. Drag empty canvas to position the claim. Put the C1 pill at roughly **⅓ from the left of the
   workspace pane**, so the `Find evidence` card to its right stays fully in frame. Pushing C1
   further right clips the card; further left wastes the pane on empty canvas.

## 9. Open the reader — last

**Do this after panning.** Dragging the React Flow pane clears the document selection, so selecting
first leaves you with an empty reader.

1. In the Sources list click **`diab-et-al-2023-bempegaldesleukin-plus-nivolumab-…`**. The reader
   opens in the lower ~45% of the Sources panel.
2. Scroll the reader to the passage beginning:

   ```
   The ORR per BICR was 27.7% (95% CI, 22.4 to 33.4) with BEMPEG plus NIVO and 36.0%
   ```

   It carries three `mark` highlights — the extracted components anchored to it. This is what makes
   the provenance leg of the story visible.

To jump there without scrolling, paste in the devtools console:

```js
[...document.querySelectorAll('p.gw-passage')]
  .find(e => e.textContent.includes('The ORR per BICR was 27.7%'))
  .scrollIntoView({ block: 'center' })
```

## 10. Capture

Full window. Verify before you shoot:

- Claim pill reads **`+16 / −4`**
- `Find evidence` card is expanded with `SUPPORTING 16` visible and not clipped at the right edge
- All four substrate chips read `Document`
- Reader shows the ORR passage
- The trial's CLAIM and both PIVOT GROUNDS pills are in frame

## Scripted alternative

`rebuild-state.mjs` does steps 2–5 and `capture-teaser.mjs` does 8–10, both via Playwright against
the same running stack. They do **not** do steps 6 or 7 — the colour bindings persist in `ui-store`
once set by hand, and the scripts do not set the pane widths, which are also remembered. Run:

```bash
node rebuild-state.mjs
STEPS=5 TX=0.26 TY=0.42 OUT=teaser.png node capture-teaser.mjs
```

`STEPS` is zoom-in clicks after Fit view, `TX`/`TY` place C1 in the pane as fractions of its width
and height.

## Measured

**The current version gives `+16 / −5`.** On 23 December 2026 the same claim retrieved the same 23
components from 17 arguments, with 16 supporting and 5 opposing. The model now judges evidence in
batches of eight, which changed one judgment. The figure and the numbers above come from the earlier
version. Retake the figure and update the paper together, or check out the earlier version to
reproduce it.

9 September 2026, `llama3.1:8b` on both slots, against the loaded Immunology corpus. Pool of 23
retrieved from 17 arguments; 16 supporting / 4 opposing; twelve of the sixteen supporting pieces from
the four mouse papers, one from the trial (`A15.C`, its design rationale), three from the review.
