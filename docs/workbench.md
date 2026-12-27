# Workbench

The workbench shows Spaces on the left and the Canvas on the right. Sources opens in a window on top.

| Part | Purpose | Code |
| --- | --- | --- |
| Sources | Upload, extract, and read documents | `features/sources`, `features/pipeline` |
| Spaces | See the whole corpus on four maps | `features/projection-view` |
| Canvas | Build and test an argument | `features/workspace` |

Spaces can be resized and collapsed. The layout is remembered. `components/Workbench.tsx` puts the
parts together.

Hovering or selecting something in Spaces or on the Canvas highlights it in the other. Hovering in
Sources changes nothing behind the window. Clicking a marked passage selects it in Spaces.

## Shapes and colors

Shape shows what a component is. It is the same everywhere.

| Component | Shape |
| --- | --- |
| Claim | Circle |
| Grounds | Square |
| Warrant | Triangle |
| Backing | Diamond |
| Qualifier | Bar |
| Rebuttal | Inverted triangle |

Color shows relations. Green supports and red opposes. In Spaces, color can also show an attribute the
analyst picks. Shapes are defined in `lib/shapes.ts` and drawn by `components/KindMark.tsx`.

The interface never shows a score. Support is a count such as `+12 / −8`, computed only by `tallyOf`
in `lib/evidence.ts`. A claim without evidence says so and does not show zero.

## Sources

The document count in the navigation bar opens Sources. The project menu opens it too. Documents are
on the left and the reader is on the right. Uploads and extraction continue when the window is
closed, and the navigation bar shows the progress. The window is built on `components/Dialog.tsx`,
which keeps the keyboard inside it and returns the focus when it closes.

Each document shows how many arguments were found and where in the text they are. The reader
shows the whole document with its headings, lists, tables, figures, and footnotes, and highlights the
components in place. Clicking a highlight selects it in the spaces. The legend counts each kind and
hides or shows its highlights. When a component rests on a whole table or figure, it is listed under it.

**Label text.** Select text in the reader to label what extraction missed. A claim starts a new
argument. Any other kind asks which claim it belongs to and lists the nearest claims first. The label
is saved in the corpus, so it appears in Spaces, in search, and in every test. A dashed underline marks
it as added by an analyst. Click it to remove it. Extracted components cannot be removed. Labels
survive a new extraction.

The bar on top shows where the arguments are, and a click on it jumps there. During extraction, a bar
shows the current stage and opens to show each document.

The extraction focus lets the analyst describe what matters before extracting. The cost line gives a
low and a high estimate for OpenAI models. With Claude it says that calls count toward the plan. The
extraction report names every model that answered.

## Spaces

Four maps show claims, evidence, warrants, and qualifiers with rebuttals. Components with a similar
meaning are close together.

- **Select.** Drag a box. A second box in another map narrows the selection to arguments in both.
- **Add.** Right-click a node or a selection to add it to the canvas.
- **Group.** Save a selection as a theme. Themes can be named, interpreted, and placed on the canvas.
  Their members are always included when a claim is tested.
- **Change the view.** Each axis and the color can show another attribute, such as the document or the
  qualifier strength. Click a legend entry to filter.
- **Read a region.** Rest the pointer inside a theme or a selection for a one-line summary.

Claims and notes the analyst writes also appear on the maps, near the components they resemble. They
have a dashed outline because they are not part of the corpus.

After a claim is tested, the maps show which arguments support or oppose it. The header shows the
count and a button to return to the normal view.

Lines differ by origin.

| Line | Meaning |
| --- | --- |
| Solid and gray | Structure inside one argument |
| Dashed and gray | A relation between claims of different arguments |
| Solid with an arrow | A link the analyst drew |
| Dashed, green or red | A judgment from the current test |
| Dotted | The similar components that set a node's position |

## Canvas

### Start

An empty canvas offers three ways to begin. Write a claim, record evidence, or ask the corpus.

The command bar takes a request in plain language. It adds components, writes claims, or answers a
question. It never writes free text onto the canvas on its own. Press `/` to focus it.

### Nodes

| Node | Contents |
| --- | --- |
| Component | A component from the corpus |
| Claim, note, and other written components | What the analyst wrote |
| Theme | A group from Spaces |
| Result | The outcome of an operation |
| Collapsed argument | All parts of one argument in a circle |

Every node has a **⋯** button. It opens the same menu as a right click. With several nodes selected,
the menu acts on all of them. Double-click a component to open its details.

Nodes show less as you zoom out. First the text gets shorter, then only the shape and a keyword
remain. The settings menu controls how early this happens.

### Test a claim

1. Choose **Find evidence** on a claim.
2. The result card shows each step and how many components have been judged. The run can be stopped.
3. The strongest evidence appears next to the claim, with green and red links.

With two or more claims, **Compare** judges the same evidence against all of them. The matrix has one
row per component and one column per claim. Rows that separate the claims come first.

Every judgment can be changed, and the count follows at once.

- Click a judgment in a card.
- Draw a link from evidence to a claim.
- Remove evidence from the canvas to set it aside.
- Drag evidence above or below a claim in the balance view.

If a claim, a theme, or an assessment changes after a test, the claim bar offers to test again.

A run that fails shows the reason. A failed or stopped run can be started again from its card.

### Links

Drag from the edge of a node to another node to link them. The relation is chosen from the two types
and can be changed with a right click. Drop the link on empty canvas to add a connected component
from the corpus or to write a new one.

### Undo and keyboard

| Keys | Effect |
| --- | --- |
| Cmd or Ctrl + Z | Undo |
| Cmd or Ctrl + Shift + Z | Redo |
| Delete or Backspace | Remove the selection |
| `/` | Focus the command bar |

Undo covers everything that changes the workspace, including clearing it. Changes made in one action
are undone together. The last 100 steps are kept until the page is reloaded.

### Export

The canvas can be saved as Markdown, a printable report, or an image. The report lists the claims with
their counts and evidence, the themes, the notes, and a log of every operation.

## How the canvas code works

`WorkspaceCanvas.tsx` only connects the parts. Each concern has its own hook.

| Hook | Concern |
| --- | --- |
| `useCanvasNodes` | Turns workspace data into nodes and reuses the ones that did not change |
| `useCanvasSelection` | Selection and what it highlights |
| `useNodeMenus` | Context menus |
| `useCanvasShortcuts` | Keyboard |
| `useConnections` | Drawing links |
| `useArgumentFolding` | Collapsing arguments |
| `useNodeAnimation` | Moving nodes smoothly |
| `useOperationRunner` | Running operations and storing what they stream |
| `useChainSync` | Turning canvas edits into changed judgments |

Requests for the agent are built in `requests.ts`. Functions that need no React, such as layout and
edges, are plain modules with tests.

### Saving

`workspace-ops.ts` defines the operations and `applyOperation`, the only function that changes the
structure. `workspace-store.ts` builds the operations and records them. `workspace-history.ts` keeps
the undo steps.

Moving a node, folding an argument, and receiving streamed text are not operations and are not
logged.

Workspaces are saved in IndexedDB, at most every 400 ms while editing and again when the page is
hidden. Work saved by older versions in localStorage is moved over once. If the browser refuses to
save, the canvas says so.

### Rules to keep

- Do not put `overflow-hidden` on the outer element of a node. It hides the link handles.
- Render menus into `document.body`. Inside React Flow panels they end up behind the canvas.
- Store streamed updates in batches. Storing every token makes the canvas freeze.
- Do not select the evidence of a test on the maps. It draws too many lines.
- Stance changes go through `curateResult`, so that they are logged and can be replayed.
