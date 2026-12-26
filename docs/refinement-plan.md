# Refinement plan

This plan prepares Groundwork for the UIST 2027 resubmission. The idea does not change. Analysts and
the model still reason over one typed Toulmin graph on a canvas, and every structural edit is still
an operation of the grammar in `formalism.md`.

Each item below comes from using the running system on the Immunology and Legal corpora. All of them
were carried out in December 2026.

## 1. Get people started

| Problem | Change |
| --- | --- |
| The pinned MinIO image can no longer be pulled, so a new install fails. | Use a maintained build of the same server, pinned by digest. |
| `make corpus-load` stops with an error when `data/` is missing, which is true for everyone outside the project. | Treat missing source files as a notice and finish the load. |
| The README never says that example corpora ship with the repository. | Make loading them part of the quick start. |
| The empty canvas describes features in a paragraph. | Offer the first steps as buttons. |

## 2. Keep the analyst in control

| Problem | Change |
| --- | --- |
| A wrong click cannot be reversed. | Add undo and redo. A step restores the workspace and its operation log together, so replay still holds. |
| The keyboard cannot delete a selection. | Support Delete and Backspace. |
| Operations are only reachable by right click. | Give every node a visible button that opens the same menu. |
| The canvas gets the smallest share of the screen. | Make the map collapsible, rebalance the default widths, and remember the layout. |
| Panel titles, counts, and color controls overlap. | Give the maps one shared header and show the counts of a test there once. |
| New evidence lands on top of itself on the canvas. | Space rows by the real height of a node. |

## 3. Make the agent fast to read and honest about failure

| Problem | Change |
| --- | --- |
| Testing a claim shows nothing for 45 seconds. | Stream each step as it happens, including how many components have been judged. |
| All evidence is judged in one long model call. If the model skips an item, the item silently counts as neutral. | Judge in small batches, ask again for skipped items, and report what stays unjudged. |
| "Grounds about toxicity" searches claims and returns their grounds. | Search the requested component kinds directly. |
| A model that is down looks like an unclear question. | Report the cause and offer a retry. |

## 4. Scale past a short session

| Problem | Change |
| --- | --- |
| One operation stores about 108 KB, and the browser store holds 5 MB. | Move workspaces to IndexedDB, write them in batches, and carry existing work over. |

## 5. Make the code easy to extend

| Problem | Change |
| --- | --- |
| Adding an operation means editing three `if` chains in a 1,000 line module. | Register each operation once, with its persona and its function, in one module per family. |
| `WorkspaceCanvas.tsx` holds 1,271 lines of unrelated concerns. | Split it into hooks with one concern each. |
| Three components build the same claim requests by hand. | Build them in one place. |
| The event stream sends events that no client reads. | Remove them. |
| Some exports and styles are unused. | Remove them. |

## 6. Rewrite the documentation

Rewrite the README, the contributor guide, and the agent, workbench, and architecture documents in
plain language, and bring them in line with the code.

## Out of scope

- New node kinds, edge kinds, or grammar operations.
- A chat surface.
- Confidence numbers in the interface.
- A floating toolbar on the canvas, which was removed in July 2026 in favor of context menus.
