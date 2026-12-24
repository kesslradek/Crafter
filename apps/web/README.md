# @crafter/web

The React client: what it contains today, how to run it, and how the browser tests run. Last true on 24 December 2026, after roadmap task DT.4 (the snapshot replaced and the controls ported). The editor and the phone views follow in Phase 1.

It talks only to the API.

## What exists

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.tsx` | The entry. Imports `@crafter/ui/styles.css` once and provides the TanStack Query client |
| `src/pages.ts`, `src/App.tsx` | The pages, chosen by `location.pathname`; no router |
| `src/api/` | The only code that reaches the server. `client.ts` fetches (`getJson`, `getBytes`, `postCommand`) and parses every answer with Zod (`@crafter/schema/api`), returning typed results, a failure with the API's whole failure in `detail`; `dev-fixtures.ts` holds the TanStack Query hooks for the development routes |
| `src/state/selection.ts` | The Zustand store holding the selected part's `CrafterId`. Selection lives there and nowhere else (guidelines section 3, FR-55) |
| `src/viewer/` | The smoke-test viewer: `model.ts` (parses `parts.glb` with three's `GLTFLoader`, builds a `three-mesh-bvh` tree and edge lines per part), `PartViewer.tsx` (the fiber canvas), `colours.ts` (the `part` tokens, read from CSS at run time), `format.ts` (sizes as "45 × 60 × 473.4 mm"), `probe.tsx` (the hook the browser tests use) |
| `src/dev/UiTestPage.tsx`, `src/dev/PreviewFrame.tsx`, `src/dev/previewHtml.ts` | The component test page, at `/dev/ui`; `previewHtml.ts` bundles each ported component's `preview.html` |
| `src/dev/ViewerTestPage.tsx` | The viewer test page, at `/dev/viewer` |
| `vite.config.ts` | Vite with the React plugin. Binds to `127.0.0.1` only; proxies `/api` to the Crafter server on `127.0.0.1` |

Pages: `/` (nothing built yet), `/dev/ui`, `/dev/viewer`, anything else (says there is no page there).

Components take data and callbacks; they do not fetch. `PartViewer` and `SelectionReadout` receive the model, the part list and `onSelect`; the page wires them to the hooks and the store.

## Running it

Two processes: the Crafter server with its development routes, and Vite.

```
CRAFTER_DEV_ROUTES=1 node apps/server/src/main.ts   # http://127.0.0.1:4310
pnpm --filter @crafter/web dev                       # http://127.0.0.1:5173/dev/viewer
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

## The reconcile screen and the cut list (V1.7, V1.10)

Two page components, each taking one prop, the design's code, and each fetching its own data through the hooks in `src/api/` (`reconcile.ts`, `cut-list.ts`, `settings.ts`). They render only the content below the shell; the shell (app bar, design bar with "Import again", destinations) is not theirs.

| Export | From | Path the real router serves it at |
| --- | --- | --- |
| `ReconcilePage({ designCode })` | `src/screens/reconcile/index.ts` | `/designs/:code/reconcile` |
| `CutListPage({ designCode })` | `src/screens/cut-list/index.ts` | `/designs/:code/cut-list` (reads `?part=`) |
| `CutListPrintPage({ designCode })` | `src/screens/cut-list/index.ts` | `/designs/:code/cut-list/print`, with no shell |

**Development routes.** Until the real router exists they are mounted at `/dev/reconcile/:code` (and, for the cut list, `/dev/cut-list/:code` and `/dev/cut-list/:code/print`) by `src/screens/reconcile/DevRoutes.tsx`, inside a stand-in `Shell` fed from the reads that exist. `pages.ts` and `App.tsx` carry three lines for it (`dev-screen`). Scaffolding: remove it when the real routes are wired.

**The reconcile screen** (`src/screens/reconcile/`, DT.1, guidelines 7.4, D6 to D11, D24, FR-61). From `GET /api/designs/:code/reconciliation`: the facts of the import (file, time, FreeCAD version, what was found, parameters, and the parameters the latest import changed); the counts as links; then one section per case, each with the brand book's status word and badge: parts missing from the model (reassign to any unlinked solid, the same-shape one only suggested, D9; delete the record in a danger dialog; or leave it), IDs the plan does not know (adopt, `adoptParts`, no write to the model), solids with no ID (tick, reorder by "Move up" and "Move down", see the code each will get, confirm; never dismissed, D8), geometry changed (shape with sizes before and after, volume and centre shift; moved with distance and direction), "check my model" (unsupported objects and findings by severity, in the bridge README's wording) and the unchanged parts, collapsed. One ID on several objects shows only the stop: the owner picks the object that keeps it, one code at a time.

Every command that writes the model asks first in a dialog: what is written, how Crafter writes safely, and, as far as spike S6 knows it, what happens when the file is open in FreeCAD; afterwards a notice says to reopen the file in FreeCAD. The notice takes focus, so focus is never left on a control the command removed. Every typed failure (an import's bridge reason, a stamp's, `stamping-disabled`, `model-changed-since-import`, `design-busy`, `import-running`, a list that changed) is a notice with what to do next (`wording.ts`). An import started anywhere in the page load, the shell's "Import again" included, runs under one mutation key (`importModelKey`), so this screen shows its result (`useLastImport`). "Show in model" links to `/designs/:code?part=P-002`.

**The cut list on screen** (`src/screens/cut-list/CutListPage.tsx`, DT.5, FR-05, FR-04, D13 to D21, D25). From `GET /api/designs/:code/cut-list`: the facts (target moisture content, or "Not set" with "Set it for the design…", a dialog that sends `updateDesignDetails` with the design's other two details unchanged; the model and the time of its import; the counts; what is not on the list), then one table per group in the server's order: quantity and codes, finished T × W × L (or the three sizes smallest first while the grain is undecided, a length with its source mark, or the missing value), rough size or "Not entered" ("Not wood" where D16 says it does not apply), the grain mark with its figure, "same blank, other shape", and for an incomplete row what it lacks with links into the part's record in the model view. A row's name is a button that selects it; the selection is kept in the address (`?part=P-002`) and "Show in model" opens `/designs/:code?part=P-002`. **The shared selection store is not used**: it is the model view's (another branch); the address parameter is the hand-over. The parts not on the list are in a collapsed section with why, and a sentence that makes the totals add up. "Print cut list" asks for the author once when none is set (`setAuthor`, D20), then opens the print page.

**The cut list on paper** (`src/screens/cut-list/CutListPrintPage.tsx`, FR-01, D3, D18, D19). From `GET /api/designs/:code/cut-list/print`, read once per page load (the issue time is the server's for that request). The page lays every table out once out of sight at the sheet's own width, measures the body, the header row, each caption and each row, and `paginate.ts` (pure, tested with plain numbers) places whole rows on sheets: one visible header row per sheet, a caption repeated as "continued" on the next sheet, never a caption alone at the foot, the closing line that accounts for the parts not on the list at the end of the last sheet. It then checks the sheets it drew and lays out again with less room if a body overflows. Each sheet has the title block with every FR-01 field, "Draft" twice, "sheet n of m", the legend with the import's time, and, for an incomplete list, crossed tick boxes, dashed missing values and "Incomplete" with how many rows on which sheets (D18). `@page { size: A4 landscape; margin: 0 }`; the bar above the sheets (Print, the author when none is set) is not printed. No fills or grounds on paper. The owner presses Print; the browser prints (D3).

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

The config starts its own pair: the Crafter server with `CRAFTER_DEV_ROUTES=1` on port 47310 and Vite on port 47311, both on 127.0.0.1, and stops both with SIGTERM afterwards (the server then removes its temporary library). If either port is taken, the run stops with a message naming the port; it never stops a program it did not start. The ports are not the development defaults, so a running development pair does not get in the way.

| File | What it checks |
| --- | --- |
| `e2e/viewer.spec.ts` | `/dev/viewer`: the scene holds exactly 28 meshes named `P-001` to `P-028`; a real mouse click on P-001 and on P-007, each at a point where that part is visible, selects it, shows its size and colours it `part-selected`; the readout uses the `code` and `dimension` type styles; Tab never lands on the canvas and reaches the clear button; clicking empty space clears the selection; every request went to 127.0.0.1. It prints a frame time while orbiting with the mouse (spike S5) |
| `e2e/ui.spec.ts` | `/dev/ui`: for every ported component, every element of every specimen and its twin in the preview frame agree on colour, background colour, border (width, style and colour of each side, and radius), font family, size and weight, height and padding; a property the preview sets inline on an element is not compared there, nor a border colour where both borders are `none`. Also: the dialog over the page takes focus, traps Tab and Shift+Tab, closes on Escape and gives focus back to its opener; the working material picker opens, moves between woods with the arrow keys and closes on Escape with focus back on its button |
| `e2e/phone.spec.ts` | Both pages at 390 × 844 with touch: no horizontal scrolling; a tap selects a part |
| `e2e/cut-list.spec.ts` | `/dev/cut-list/:code` and its print page, the hex pendant adopted and recorded by commands: the row of five segments and the sixth apart, the canopy's grain and the LED strip's length missing until set by commands, the moisture content set through the screen's dialog, the selection in the address and "Show in model", what is not on the list, the author asked for at the first print; the print page incomplete (crossed rows, "Incomplete") and complete: two sheets, "1 of 2" and "2 of 2", every title block field, Draft, one header row per sheet, no body overflowing, quantities 24 plus 4 not on the list making 28, and a PDF from Playwright's `page.pdf()` with exactly two A4 landscape pages |
| `e2e/reconcile.spec.ts` | `/dev/reconcile/:code` with real FreeCAD: the pinwheel imported from the screen, its six solids reordered by keyboard and confirmed, the codes following the order, the write dialog (focus in, Escape, focus back) and the reload notice; the hex pendant adopted (28), then the ring widened to 800 mm with sizes before and after; a missing part reassigned and another deleted; a duplicated ID settled; "check my model" for `fixtures/conventions`; no sideways scrolling at phone width. Designs are set up through the server's commands; variant models by the bridge's test job and stamp (`e2e/screens-support.ts`) |

**The probe.** `/dev/viewer` mounts `window.crafterViewerProbe` (`src/viewer/probe.tsx`): part names, mesh count, a screen point where a named part is the first hit (found by raycasting the part's own triangles, so no pixel position is written in a test), a point that hits nothing, a part's fill colour, and a frame log. It only reads the scene.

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
