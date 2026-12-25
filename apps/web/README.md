# @crafter/web

The React client: what it contains today, how to run it, and how the browser tests run. Last true on 24 December 2026, after roadmap tasks V1.7 to V1.10 were joined (V1.11): the frame, the designs, the model view with its viewer and the part panel, the reconcile screen, and the cut list on screen and on paper, all under one router and one shell.

It talks only to the API.

## What exists

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.tsx` | The entry. Imports `@crafter/ui/styles.css` once and provides the TanStack Query client |
| `src/pages.ts`, `src/App.tsx` | The routes, matched from the path (`routeFor`), and the page for each. No router library |
| `src/app/navigation.ts` | History navigation: every link is a real `<a href>`; a click on one inside the app becomes `history.pushState`, so back, forward and reload work on every page. A page may hand the next one a notice through the history entry (`navigate(href, flash)`) |
| `src/app/DesignShell.tsx` | The shell of every design page: app bar and breadcrumb, design bar (name, code, revision, draft badge, model state with the time of the import, "Import again", "Edit design details…"), the destinations Model, Reconcile (with the count left to settle) and Cut list, the first and last carrying the selected part. It runs the import and, on the model view and the cut list, shows its progress and failure; holds the design details dialog (D21) |
| `src/app/selection-address.ts` | `useSelectionInAddress`: the selected part in the address, `?part=P-002`, read into the store on arrival and written back in place (FR-55) |
| `src/app/format.ts`, `labels.ts`, `settle.ts`, `notices.tsx`, `import-failure.ts`, `FeedbackNotice.tsx` | Wording: figures, sizes, volumes, times ("the import of 16:42"), codes, lists and counts, the one copy of each for the whole client (`format.ts`; the reconcile screen keeps only its shifts, finished sizes and parameter changes in its own `format.ts`); the badge and word of every state and the six layers (`labels.ts`); what an import left to settle (the one count the destination, the model view's notice and the reconcile screen's summary use); a failed read (`notices.tsx`); **a failed import, worded once** (`importFailureWording` in `import-failure.ts`) for the shell, the new design page and the reconcile screen, which leaves out only the stop it shows itself; `FeedbackNotice` draws such a notice with its one action wired |
| `src/api/` | The only code that reaches the server. `client.ts` (reads: `{ ok: false, reason, message }`) and `command.ts` (commands: `{ ok: false, failure }`, the API's whole refusal with `issues`, `bridgeReason`, `stampReason`, `duplicates` and the rest) parse every answer with Zod (`@crafter/schema/api`). Hooks: `designs.ts` (list, design, the reconciliation, create, attach, the import with `useLastImport`, design details), `reconcile.ts` (the five reconcile commands), `parts.ts` (parts, `parts.glb`, a part's record, the part commands, identical groups), `cut-list.ts` (the cut list and its print data), `settings.ts` (the author), `materials.ts`, `dev-fixtures.ts`. Every query of a design is keyed `['designs', code, …]` (`designKeys`), so a command invalidates all reads of its design: see "One import, one set of reads" below |
| `src/state/selection.ts`, `src/state/visibility.ts` | The Zustand store: the selected part's `CrafterId`, the parts shown as the same shape while its group is shown, the design they belong to, and the parts hidden from the model view's drawing, per design. Selection lives there and nowhere else while a page is open; the address carries it between pages (FR-55). `visibility.ts` holds the rules of hiding as pure functions: what may be hidden, a layer's state, what the viewer's line counts (FR-38, FR-43) |
| `src/screens/designs/` | `DesignsPage` (artboard A) and `NewDesignPage` (B: `createDesign`, `attachModel`, `importModel`) |
| `src/screens/model/` | `ModelPage` (C, H1 to H5), `PartList`, the notices, `PartPanel` with `RecordSection` and `PanelSections` (D to G2), and the pure helpers `part-list.ts`, `record.ts`, `visibility-wording.ts` (the words of showing and hiding) |
| `src/screens/reconcile/` | `ReconcilePage` (DT.1): `sections.tsx` (one per case), `StoppedView.tsx`, `dialogs.tsx` (the write dialogs), and the pure `wording.ts` (every failure of a command or a read as a notice, the import's from `app/import-failure.ts`), `format.ts`, `order.ts` |
| `src/screens/cut-list/` | `CutListPage` and `CutListPrintPage` (DT.5), with the pure `rows.ts` and `paginate.ts` |
| `src/viewer/` | `model.ts` (parses `parts.glb`: parts and unlinked solids by their glTF extras), `ModelViewer.tsx` (the model view's canvas: paints, dimming, the hidden selection drawn through, dashed unlinked solids, picking, framing), `PartPreviewCanvas.tsx` (the panel's own preview), `framing.ts` (tight framing of the drawing's vertices), `colours.ts` (the paints through `readViewerColours` of `@crafter/ui`), `probe.tsx` (the browser tests' hook), and the test page's `PartViewer.tsx` |
| `src/dev/UiTestPage.tsx`, `src/dev/PreviewFrame.tsx`, `src/dev/previewHtml.ts` | The component test page, at `/dev/ui` |
| `src/dev/ViewerTestPage.tsx` | The viewer test page, at `/dev/viewer` |
| `vite.config.ts` | Vite with the React plugin. Binds to `127.0.0.1` only; proxies `/api` to the Crafter server on `127.0.0.1` |

## Routes

| Path | Page |
| --- | --- |
| `/`, `/designs` | The designs of the library, with each model's state, the parts in the plan and what to do next |
| `/designs/new` | New design: code, name, intended use, optional `.FCStd`; creates, copies the file into the library, imports |
| `/designs/:code` | The model view: no model (attach), not imported (import), or the part list beside the 3D viewer, and the part panel once a part is selected. `?part=P-002` selects that part |
| `/designs/:code/reconcile` | The reconcile screen, inside the shell |
| `/designs/:code/cut-list` | The cut list on screen, inside the shell. `?part=P-002` selects that part's row |
| `/designs/:code/cut-list/print` | The printable sheets, with no shell |
| `/dev/ui`, `/dev/viewer` | The test pages |
| anything else | Says there is no page there, with links |

**The viewer.** Parts at rest in `part` with `part-edge` edges; one selected: it in `part-selected`, the rest in `part-dim` with `part-edge-dim` edges; while its group is shown, the same-shape parts in `part-match`; a selected part hidden inside others drawn through them in outline (D23: `part-selected` lines at `viewer-line-selected`, drawn only where something is in front); solids with no ID as dashed `accent-text` outlines, never selectable (D24). Flat fills, no lights. The camera frames the drawing's vertices tightly once the canvas has its size; "Fit model" frames the selection if there is one, "Reset view" goes back to the first view; when the canvas changes size and the view has not been moved since, it is framed again. A part still to adopt is drawn but cannot be selected. In the model view the frame is a column (`app.css`): the canvas takes the height above the foot, so the gestures hint and "Clear selection" have their own line however the hint wraps; the toolbar and the note stay over the drawing's top corners. The canvas is not a Tab stop: the part list is the keyboard path, and closing the panel puts focus back on the part's row. A hidden part is not drawn and cannot be picked; everything above holds among the parts drawn. "Fit model" frames the selection, or what is drawn (the parts shown and the solids with no ID), or the whole model when every part is hidden.

**Showing and hiding parts** (FR-38, its show and hide only; FR-43). Each row of the part list ends in an icon button that hides or shows that part in the drawing: the icon is the part's state (`show` while it is drawn, `hide` while it is not) and its label the action, naming the part, "Hide P-002 Ring segment 2" or "Show P-002 Ring segment 2". A hidden part's row stays in the list, in `ink-muted`, with the word "Hidden" under its name. The row's button is the icon button at its one desk size, `control-md`; it reaches into the compact cell's padding (`app.css`) instead of adding to it, so a row is no taller than its text and the button is level with the part's name (`e2e/model.spec.ts` measures both). At phone width it is still smaller than `control-touch`: the icon button has a `touch` size, but the list has no phone form that would switch to it (not done here). Each layer's head has one such button for all of its parts, and says "2 of 7 hidden" under the layer's name while any is hidden; when some are hidden and some shown, the button shows them all ("Show all 7 parts of the electrical layer"), so one press always ends in a whole layer shown or hidden, and a layer is hidden only from a layer wholly shown. The head's button acts on the whole layer, whatever the finder holds. The safety layer has no button, in its head or its rows, and says "The safety layer is always shown." under its name; the store refuses to hide a part on it whatever asks. A part missing from the model has no button: it is not drawn anyway. While anything is hidden, the viewer's foot says how many parts and from which layers ("16 parts are hidden, from the wood and electrical layers.", "All 28 parts are hidden, …") with "Show all parts"; that button then gives focus to "Fit model" beside it, as the line goes. Every other button keeps focus when pressed, since it stays where it was.

Two rules join hiding to the selection: **selecting a hidden part shows it again** (from the list, the cut list or a `?part=` address: you cannot inspect what you cannot see, and a panel open on an undrawn part would mislead), and **hiding the selected part ends the selection**, so the panel closes; focus stays on the button just pressed, which is in that part's row. So the selected part is never hidden.

Hiding is a way of looking, not a fact about the plan: nothing is stored in the database and no request is made. The cut list, the reconcile screen, the printed sheet and the part panel's own preview are unchanged by it. The hidden parts live in the Zustand store, per design, so the Model, Reconcile and Cut list destinations keep them while the page is open; they last for the page's life only, and a reload shows every part again: a page opened afresh never starts with something left out unnoticed (FR-43), and keeping a way of looking for later is what saved views (FR-38) will be for. After an import, a part no longer drawn leaves the hidden set and a new part is shown.

**Layers** (FR-31, FR-37). Every part is on one of the six layers. In the part panel's record the layer is shown with its `LayerLabel`; in the edit view it is a `Select` of the six names (six options are a select in the design system, and a native select shows words only, so the chosen layer is named below it again with its swatch and icon), saved when chosen by `setPartLayer`. A follower in an identical group is on its leader's layer and is edited through the leader, like the rest of its record; the leader's caption says its identical parts move with it. The answer moves the part, and the group it leads, to its new group in the parts list at once (`withLayer` in `src/api/parts.ts`, before the list is read again); the selection stays, so the panel stays open on it and its row is scrolled into view in its new group. What is hidden is per part, not per layer: a moved part keeps the state it had, so a shown part moved into a layer whose parts are all hidden makes that layer mixed ("2 of 3 hidden", and the head's button shows them all); a hidden part moved onto the safety layer is shown and leaves the hidden set (`hideableCodes` in `src/state/visibility.ts`), so it is not hidden again if it is moved off later. On the reconcile screen each solid with no ID has its own layer select in the Layer column, starting on Wood (the import reads no hints from an object with no ID, so there is no hint to start from), with the chosen layer's swatch and icon before it; the write dialog lists each solid's layer, and `confirmUnlinkedSolids` takes them as `layerCodes`. FreeCAD's type of each solid moved into its Object cell to make room.

**The part panel.** Each edit is its own command, sent when a choice is made (material, kind, grain, parameter) or when "Save" is pressed (rough size, typed length); the panel shows the record the server answers, and a refusal under the field it concerns, in the server's words. The part's own preview keeps its canvas inside the frame's padding, so its caption is never drawn over the part; its first view waits for `parts.glb` when the panel opens before the drawing has been read (a reload with `?part=`).

## Running it

**For real use, one process: `pnpm start`** at the repository root. It builds this app with Vite's production build into `apps/web/dist` and starts the Crafter server, which serves the build and the API together on `http://127.0.0.1:4310/` (`apps/server/README.md`, "Starting it"). Every page works when opened by its address or reloaded. The build splits the client: the model view and the viewer test page are loaded when first opened (`React.lazy` in `App.tsx`, and `parsePartsGlb` imported on demand in `src/api/parts.ts`), so three.js, the heaviest part, is in a chunk of its own. Sizes on 25 December 2026, minified: the entry chunk 715 kB (193 kB gzipped; React, TanStack Query, Zod, the components, and the component test page with the design system's previews, which is in every build on purpose and is rendered through `App` by `App.test.tsx`, so it is not lazy), the three.js chunk 948 kB (251 kB gzipped), the model view 70 kB and the GLB parsing 93 kB. Vite still warns that two chunks are over 500 kB; the warning is left on, since hiding it would hide the fact.

**In development, two processes:** the Crafter server and Vite. The server needs a library: `CRAFTER_LIBRARY` (a real one, outside this repository, D4) or `CRAFTER_TEMP_LIBRARY=1` (a throwaway one, deleted when the server stops); `CRAFTER_DEV_ROUTES=1` adds `/dev/viewer`'s fixture routes and nothing else.

In development on the owner's library (open `http://127.0.0.1:5173/`):

```
CRAFTER_LIBRARY=/path/outside/this/repository node apps/server/src/main.ts   # http://127.0.0.1:4310
pnpm --filter @crafter/web dev                                               # http://127.0.0.1:5173/
```

With a real library the server does not stamp model files yet (`stamping-disabled`, roadmap V1.4): on the reconcile screen, confirming solids with no ID, reassigning a missing part and settling a duplicated ID answer with a notice that says so; adopting parts that already carry IDs, deleting a record, the model view and the cut list all work.

In development, on a throwaway library where stamping works (it only ever holds uploaded copies):

```
CRAFTER_TEMP_LIBRARY=1 CRAFTER_DEV_ROUTES=1 node apps/server/src/main.ts
pnpm --filter @crafter/web dev
```

To open a throwaway library that already holds designs, start the server with `CRAFTER_DEMO_DESIGNS=1` as well: it adds the hex pendant, the twist floor lamp, the arc floor lamp, the wave shelf and the square beam pendant from `fixtures/`, each imported and adopted (`apps/server/README.md`, "The demo designs"). They appear in the designs list within a few seconds of the start.

```
CRAFTER_TEMP_LIBRARY=1 CRAFTER_DEMO_DESIGNS=1 node apps/server/src/main.ts
```

| Variable | Default | Read by | What it does |
| --- | --- | --- | --- |
| `CRAFTER_SERVER_PORT` | `4310` | `vite.config.ts` | Where `/api` is proxied; the same variable sets the server's port |
| `CRAFTER_WEB_PORT` | `5173` | `vite.config.ts` | Vite's own port (strict: a taken port fails, it does not move on) |

`/dev/ui` works without the server. `/dev/viewer` without it says the server does not answer.

```
pnpm --filter @crafter/web build     # into apps/web/dist
pnpm --filter @crafter/web preview   # serves the build at http://127.0.0.1:4173/dev/ui (no /api proxy)
```

`pnpm start` serves the same build with the API, so `preview` is needed only to look at the build without a server.

## The reconcile screen and the cut list (V1.7, V1.10)

Three page components, each taking one prop, the design's code, and each fetching its own data through the hooks in `src/api/`. `ReconcilePage` and `CutListPage` render only the content below the shell, inside `DesignShell`'s `<main>`; `CutListPrintPage` is a whole printable document with no shell.

| Export | From | Route |
| --- | --- | --- |
| `ReconcilePage({ designCode })` | `src/screens/reconcile/index.ts` | `/designs/:code/reconcile` |
| `CutListPage({ designCode })` | `src/screens/cut-list/index.ts` | `/designs/:code/cut-list` (`?part=`) |
| `CutListPrintPage({ designCode })` | `src/screens/cut-list/index.ts` | `/designs/:code/cut-list/print`, with no shell |

**The reconcile screen** (`src/screens/reconcile/`, DT.1, guidelines 7.4, D6 to D11, D24, FR-61). From `GET /api/designs/:code/reconciliation`: the facts of the import (file, time, FreeCAD version, what was found, parameters, and the parameters the latest import changed); the counts as links; then one section per case, each with the brand book's status word and badge: parts missing from the model (reassign to any unlinked solid, the same-shape one only suggested, D9; delete the record in a danger dialog; or leave it), IDs the plan does not know (adopt, `adoptParts`, no write to the model), solids with no ID (tick, reorder by "Move up" and "Move down", see the code each will get, choose each one's layer, confirm; never dismissed, D8). A move that can never act on a row is not drawn: the first row has no "Move up" and says "First of 6" in its place, the last no "Move down" and says "Last of 6", so the column shows no grey disabled buttons and every row says where it stands; the two slots, up above down and each a control high, keep the buttons of all rows in line, geometry changed (shape with sizes before and after, volume and centre shift; moved with distance and direction), "check my model" (unsupported objects and findings by severity, in the bridge README's wording) and the unchanged parts, collapsed. One ID on several objects shows only the stop: the owner picks the object that keeps it, one code at a time.

Every command that writes the model asks first in a dialog: what is written, how Crafter writes safely, and, as far as spike S6 knows it, what happens when the file is open in FreeCAD; afterwards a notice says to reopen the file in FreeCAD. The notice takes focus, so focus is never left on a control the command removed. Every typed failure (an import's bridge reason, a stamp's, `stamping-disabled`, `model-changed-since-import`, `design-busy`, `import-running`, a list that changed) is a notice with what to do next (`wording.ts`). An import started anywhere in the page load, the shell's "Import again" and the model view's "Import model" included, is the one mutation (`useImportModel`, key `importModelKey`), so this screen shows its progress, its result and its failure (`useLastImport`), and the shell shows none of its own here. "Show in model" links to `/designs/:code?part=P-002`.

**The cut list on screen** (`src/screens/cut-list/CutListPage.tsx`, DT.5, FR-05, FR-04, D13 to D21, D25). From `GET /api/designs/:code/cut-list`: the facts (target moisture content, or "Not set" with "Set it for the design…", a dialog that sends `updateDesignDetails` with the design's other two details unchanged; the model and the time of its import; the counts; what is not on the list), then one table per group in the server's order: quantity and codes, finished T × W × L (or the three sizes smallest first while the grain is undecided, a length with its source mark, or the missing value), rough size or "Not entered" ("Not wood" where D16 says it does not apply), the grain mark with its figure, "same blank, other shape", and for an incomplete row what it lacks with links into the part's record in the model view. A row's name is a button that selects it, in the one selection store the model view uses (a row of several also shows the others, `showMatches`, so the model view paints them in `part-match` when "Show in model" opens it); the selection is kept in the address (`?part=P-002`) and "Show in model" opens `/designs/:code?part=P-002`. The parts not on the list are in a collapsed section with why, and a sentence that makes the totals add up. "Print cut list" asks for the author once when none is set (`setAuthor`, D20), then opens the print page.

**The cut list on paper** (`src/screens/cut-list/CutListPrintPage.tsx`, FR-01, D3, D18, D19). From `GET /api/designs/:code/cut-list/print`, read once per page load (the issue time is the server's for that request). The page lays every table out once out of sight at the sheet's own width, measures the body, the header row, each caption and each row, and `paginate.ts` (pure, tested with plain numbers) places whole rows on sheets: one visible header row per sheet, a caption repeated as "continued" on the next sheet, never a caption alone at the foot, the closing line that accounts for the parts not on the list at the end of the last sheet. It then checks the sheets it drew and lays out again with less room if a body overflows. Each sheet has the title block with every FR-01 field, "Draft" twice, "sheet n of m", the legend with the import's time, and, for an incomplete list, crossed tick boxes, dashed missing values and "Incomplete" with how many rows on which sheets (D18). `@page { size: A4 landscape; margin: 0 }`; the bar above the sheets (Print, the author when none is set) is not printed. No fills or grounds on paper. The owner presses Print; the browser prints (D3).

## One import, one set of reads, one selection

- **One import.** `useImportModel()` in `src/api/designs.ts` is the only import: the shell's "Import again", the model view's "Import model", and the reconcile screen's and the cut list's own buttons all call it with `{ designCode }`, under the one mutation key `['command', 'importModel']`. `useLastImport(code)` reads the latest attempt for that design from TanStack Query's mutation cache, so any screen shows an import another started: the shell (on the model view and the cut list) its progress and failure, the reconcile screen the same and what the import found. A second press while one runs does nothing.
- **One reconciliation read.** `useReconciliation(code, enabled)` in `src/api/designs.ts`, keyed `['designs', code, 'reconciliation']`: the shell's count, the model view's notices and panel, the list of designs and the reconcile screen read the same cache entry. What is "left to settle" is counted once, in `src/app/settle.ts` (missing + solids with no ID + IDs to adopt; when the import stopped, the duplicated IDs), and the reconcile screen's summary uses the same function.
- **One set of keys, and what each command makes stale.** Every read of a design is under `['designs', code]`: detail, reconciliation, parts, each part's record, `parts.glb` (by the import's hash), the cut list, its print data. An import or a reconcile command, refused or not, invalidates all of them but the drawing, and the list of designs (`invalidateDesign`); the drawing is keyed by the hash of the import it comes from, so a command that changes it changes its key. A part command answers the part's record and invalidates the rest of its design, the cut list included. `updateDesignDetails` answers the design and invalidates the rest. `setAuthor` invalidates the author and every design's print data. `src/api/reconcile.test.ts` pins this map.
- **One command helper and one failure shape.** Commands go through `postCommand` and `postForm` in `src/api/command.ts` and answer `CommandResult<T>`; a refusal is `{ ok: false, failure }`, the API's whole failure. Reads answer `ApiResult<T>` from `src/api/client.ts`. The reconcile screen's wording (`wording.ts`) takes a `CommandFailure`, which a read's failure also is.
- **One selection (FR-55).** The Zustand store is the selection while a page is open. The model view and the cut list call `useSelectionInAddress`, which on arrival (and on back and forward) takes the selection from `?part=`, and afterwards writes every change back into the address in place, adding no history entry. The shell's Model and Cut list destinations carry the selected part, "Show in model" and the panel's "Show in cut list" link with it, so a part selected on one is selected on the other, and a reload keeps it. The list of designs clears the selection, which belongs to one design.

## The viewer test page

`/dev/viewer` shows the hex pendant: the server copies the fixture into its temporary library and runs FreeCAD's `import` on the first request (a second or two), then the page draws `parts.glb`.

- Parts are drawn in `part` with `part-edge` edges on a `surface` ground, flat fill, no lights, shading, shadows or reflections. The colours are read from the CSS custom properties at run time; the source holds no colour value.
- Drag to turn the model (drei's `OrbitControls`), scroll to zoom. The camera frames the whole model once on load.
- Click a part: its `CrafterId` goes into the Zustand store; the part turns `part-selected`; the readout shows the ID (`code` type style), the label and the finished size (`dimension` type style). Click empty space, or the "Clear selection" button, to clear it. A press that moves more than a few pixels before release is an orbit, not a click.
- Not built (Phase 1): dimming of the other parts, a part panel, a preview, section and exploded views, keyboard selection of parts.
- **Keyboard.** The canvas is not in the tab order, so focus never enters it and Tab moves on past it; the "Clear selection" button is reachable and shows the focus ring. Nothing in the drawing itself can be operated by keyboard yet. The drawing is a `role="img"` with an accessible name.
- Nothing is fetched from outside: three's `GLTFLoader` is used with no Draco, KTX2 or meshopt decoder, and no drei helper that loads from a CDN (`Environment`, `Text`, `useGLTF`) is used. The browser test checks every request.

## The component test page

`/dev/ui` shows, for every ported component, the design system's own preview (left, run by `bundle.js` in its own document) next to the same rows rendered by the React components (right, from `@crafter/ui/previews`). The rows on the right are the ones `packages/ui/src/preview.test.tsx` compares with the preview's markup; the browser test compares their computed styles. An index at the top links to each component, grouped; a last section lists what is not ported and why.

Below Button are the combinations its preview does not show. Below Dialog is a real dialog over the page ("Open the dialog") to try its focus trap, Escape and the return of focus; below MaterialPicker, a working picker. The printed sheet is shown at its paper size (A4 landscape at 96 dpi) and scrolls sideways inside its column.

At desk width the two columns sit side by side; when the page is narrower than about 480 px they stack. A specimen wider than its column scrolls inside it.

What still needs a person, at desktop and phone width: hovering each control changes it as on the left; the Tab key reaches every enabled control and shows the focus ring (a paper gap and a copper ring); disabled controls have the sunken ground and muted text, not lowered opacity; the open dialog's scrim covers the page.

The page is in every build, not only in development, so that the built CSS is what gets compared.

## Browser tests

```
pnpm test:e2e                       # the browser tests alone
pnpm test                           # Vitest, then the browser tests
CRAFTER_SKIP_E2E=1 pnpm test        # Vitest only; the run prints that the browser tests were skipped
```

**They need Google Chrome installed** (`/Applications/Google Chrome.app` on macOS). `playwright.config.ts` uses Playwright's `chrome` channel, which drives the installed Chrome, so no browser is downloaded and `playwright install` is never needed. If Chrome is missing the run stops at once and says so. Chrome runs headless; WebGL works with no launch flag (on 24 December 2026: Chrome 159, ANGLE on Metal, Apple M3).

The config starts its own pair: the Crafter server with `CRAFTER_DEV_ROUTES=1` on port 47310, started through `pnpm start`'s entry (`apps/server/src/start.ts`), so it builds this app first (about a second) and serves the build beside the API, and Vite on port 47311, both on 127.0.0.1, and stops both with SIGTERM afterwards (the server then removes its temporary library). If either port is taken, the run stops with a message naming the port; it never stops a program it did not start. The ports are not the development defaults, so a running development pair does not get in the way.

| File | What it checks |
| --- | --- |
| `e2e/slice.spec.ts` | The whole slice (roadmap V1.11), through the screens only, from an empty library: the designs list empty; PW-001 created with the pinwheel lamp attached through the file field and imported; on Reconcile its six solids with no ID reordered (stone base, the four planks, the globe), each starting on Wood, the stone base put on Stone and metal and the globe on Electrical, the write dialog read with each layer and confirmed, the reload notice, six parts in that order; on Model six parts in the list and the scene, a plank picked with a real click, kept across a reload with its preview drawn, its material, kind and grain set, the group of four confirmed; the list grouped by those layers; the plank leader's layer changed in the panel to Shared base, the four planks moving there at once with the row still selected and focus on the select, kept across a reload, and back to Wood; "Show in cut list" with the same part selected, the planks one row of four, the two incomplete rows completed from their own links (a material added for the base, the globe made bought), the moisture content set; Print: the author asked for once, every title block field, Draft, "1 of n", the quantities and the closing line adding up to six, `page.pdf()` at A4 landscape with one page per sheet; back, forward and reload at each step; every request to 127.0.0.1, no console error and no failed response. A second case: the hex pendant's 28 IDs adopted on Reconcile, the group of five confirmed, the cut list's row of five and the sixth apart, "Show in model" selecting the same part with the other four in `part-match`. It is its own Playwright project (`slice`), which every other file depends on, so it runs first, on the empty library; `pnpm exec playwright test --no-deps <file>` runs a file without it |
| `e2e/built-app.spec.ts` | The application as `pnpm start` runs it: the build served by the server alone on port 47310, no Vite. A design's model view opened directly by its address with a part selected, drawn (its 3D chunk loaded) and reloaded; the reconcile screen, the cut list and the printed sheets each opened directly, the sheets reloaded; scripts and fonts from the build, no Vite module, every request to that server, no console error. It found that the built app's viewer refused to draw: the production CSS writes `0.5px` as `.5px`, which `readViewerColours` did not read (fixed in `@crafter/ui`) |
| `e2e/viewer.spec.ts` | `/dev/viewer`: the scene holds exactly 28 meshes named `P-001` to `P-028`; a real mouse click on P-001 and on P-007, each at a point where that part is visible, selects it, shows its size and colours it `part-selected`; the readout uses the `code` and `dimension` type styles; Tab never lands on the canvas and reaches the clear button; clicking empty space clears the selection; every request went to 127.0.0.1. It prints a frame time while orbiting with the mouse (spike S5) |
| `e2e/ui.spec.ts` | `/dev/ui`: for every ported component, every element of every specimen and its twin in the preview frame agree on colour, background colour, border (width, style and colour of each side, and radius), font family, size and weight, height and padding; a property the preview sets inline on an element is not compared there, nor a border colour where both borders are `none`. Also: the dialog over the page takes focus, traps Tab and Shift+Tab, closes on Escape and gives focus back to its opener; the working material picker opens, moves between woods with the arrow keys and closes on Escape with focus back on its button |
| `e2e/phone.spec.ts` | Both pages at 390 × 844 with touch: no horizontal scrolling; a tap selects a part |
| `e2e/designs.spec.ts` | A design created without a model (refusals of a bad code, no name, a code taken); back, forward and reload; the list's row; a model attached through the model view's file chooser, a file that is not one refused, imported (the starter's three unlinked solids counted on Reconcile and listed there); the reconcile screen and the cut list inside the shell, the print page without it; the design details dialog (a refused moisture content, saved, kept, focus back on its opener); a design whose 28 parts went missing (set up through `createDesign`, `attachModel`, `importModel`, `adoptParts`, `attachModel` of the pinwheel lamp), the H5 panel; the list and the new design page at phone width; every request to 127.0.0.1 |
| `e2e/model.spec.ts` | The hex pendant created through the form with the real file field and imported; 28 parts in the scene before adoption, adopted through the server's `adoptParts` (the reconcile screen's own test adopts through the screen), 28 in the list; list to viewer and a real canvas click back (paints read from the scene); focus back on the row on close; the canvas never a Tab stop; material and grain set and kept across a reload; the refused rough size in the server's words; the LED strip's length from `led_len`, 2068.1 mm, kept; the group of five shown in the match paint, confirmed, P-004 split out through its dialog; a ring segment hidden from its row (gone from the scene, a real click where it was does not pick it, the row marked, the viewer's line), the electrical layer hidden from its head and one part of it shown again (the counts, the mixed state), a hidden part selected from the list and shown, the selected part hidden (selection and panel gone, focus kept), the same parts hidden after the Cut list and back, everything hidden, "Show all parts", no command sent and no console error; the same by keyboard alone (Tab order, Space and Enter, focus and its ring); phone width; every request to 127.0.0.1 |
| `e2e/cut-list.spec.ts` | `/designs/:code/cut-list` and its print page, the hex pendant adopted and recorded by commands: the row of five segments and the sixth apart, the canopy's grain and the LED strip's length missing until set by commands, the moisture content set through the screen's dialog, the selection in the address and "Show in model", what is not on the list, the author asked for at the first print; the print page incomplete (crossed rows, "Incomplete") and complete: two sheets, "1 of 2" and "2 of 2", every title block field, Draft, one header row per sheet, no body overflowing, quantities 24 plus 4 not on the list making 28, and a PDF from Playwright's `page.pdf()` with exactly two A4 landscape pages |
| `e2e/reconcile.spec.ts` | `/designs/:code/reconcile` with real FreeCAD: the pinwheel imported from the screen, its six solids reordered by keyboard and confirmed, the codes following the order, the write dialog (focus in, Escape, focus back) and the reload notice; the hex pendant adopted (28), an import started from the shell on the model view shown on the reconcile screen, then the ring widened to 800 mm with sizes before and after; a missing part reassigned and another deleted; a duplicated ID settled; "check my model" for `fixtures/conventions`; no sideways scrolling at phone width. Designs are set up through the server's commands; variant models by the bridge's test job and stamp (`e2e/screens-support.ts`) |

**The probe.** `/dev/viewer`, and the model view when Vite runs in development (`import.meta.env.DEV`), mount `window.crafterViewerProbe` (`src/viewer/probe.tsx`): part names, mesh count, a screen point where a named part is the first hit (found by raycasting the part's own triangles, so no pixel position is written in a test), a point that hits nothing, a part's fill colour, and a frame log. It only reads the scene.

**Frame time.** While the test drags the mouse, each frame is rendered by the probe as `gl.render` followed by a one-pixel `readPixels`, which waits for the GPU; the log holds that time per frame and the interval between frames. A rough number, not a benchmark: the interval is held to the display rate, and the render time is CPU plus GPU for one frame at device pixel ratio 1.

Screenshots: with `CRAFTER_SCREENSHOT_DIR=<folder>` set the tests save the viewer at rest and with a part selected, and `/dev/ui`, at desktop and phone width, into that folder; otherwise into `test-results/` (not committed).

## May import

`@crafter/schema` (types only at the root; values from `@crafter/schema/closed-sets` and `@crafter/schema/api`), `@crafter/domain`, `@crafter/ui`. No file, database or bridge access. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's unit tests: `pnpm test:unit --project web`.
