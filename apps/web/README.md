# @crafter/web

The React client: what it contains today, how to run it, and how the browser tests run. Last true on 24 December 2026, after roadmap tasks V1.8 and V1.9 (the frame, the designs, the model view with its viewer, the part panel). The reconcile screen and the cut list are built on another branch; until it is merged their routes show a placeholder (`src/app/pending-screens.tsx`).

It talks only to the API.

## What exists

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.tsx` | The entry. Imports `@crafter/ui/styles.css` once and provides the TanStack Query client |
| `src/pages.ts`, `src/App.tsx` | The routes, matched from the path (`routeFor`), and the page for each. No router library |
| `src/app/navigation.ts` | History navigation: every link is a real `<a href>`; a click on one inside the app becomes `history.pushState`, so back, forward and reload work on every page. A page may hand the next one a notice through the history entry (`navigate(href, flash)`) |
| `src/app/DesignShell.tsx` | The shell of every design page: app bar and breadcrumb, design bar (name, code, revision, draft badge, model state, "Import again", "Edit design details…"), the destinations Model, Reconcile (with the count left to settle) and Cut list. It runs the import and shows its failure; holds the design details dialog (D21) |
| `src/app/pending-screens.tsx` | `ReconcilePage`, `CutListPage`, `CutListPrintPage`: placeholders, replaced by re-exports when the other branch is merged |
| `src/app/format.ts`, `labels.ts`, `settle.ts`, `notices.tsx` | Wording: figures, times, lists; the badge and word of every state; what an import left to settle; read and import failures as notices |
| `src/api/` | The only code that reaches the server. `client.ts` (reads) and `command.ts` (commands, returning the API's whole refusal) parse every answer with Zod (`@crafter/schema/api`). Hooks: `designs.ts` (list, design, reconciliation counts, create, attach, import, design details), `parts.ts` (parts, `parts.glb`, a part's record, the part commands, identical groups), `materials.ts`, `dev-fixtures.ts`. Every query of a design is keyed `['designs', code, …]`, so a command invalidates all reads of its design |
| `src/state/selection.ts` | The Zustand store: the selected part's `CrafterId`, and the parts shown as the same shape while its group is shown. Selection lives there and nowhere else (FR-55) |
| `src/screens/designs/` | `DesignsPage` (artboard A) and `NewDesignPage` (B: `createDesign`, `attachModel`, `importModel`) |
| `src/screens/model/` | `ModelPage` (C, H1 to H5), `PartList`, the notices, `PartPanel` with `RecordSection` and `PanelSections` (D to G2), and the pure helpers `part-list.ts`, `record.ts` |
| `src/viewer/` | `model.ts` (parses `parts.glb`: parts and unlinked solids by their glTF extras), `ModelViewer.tsx` (the model view's canvas: paints, dimming, the hidden selection drawn through, dashed unlinked solids, picking, framing), `PartPreviewCanvas.tsx` (the panel's own preview), `framing.ts` (tight framing of the drawing's vertices), `colours.ts` (the paints through `readViewerColours` of `@crafter/ui`), `format.ts`, `probe.tsx` (the browser tests' hook), and the test page's `PartViewer.tsx` |
| `src/dev/UiTestPage.tsx`, `src/dev/PreviewFrame.tsx`, `src/dev/previewHtml.ts` | The component test page, at `/dev/ui` |
| `src/dev/ViewerTestPage.tsx` | The viewer test page, at `/dev/viewer` |
| `vite.config.ts` | Vite with the React plugin. Binds to `127.0.0.1` only; proxies `/api` to the Crafter server on `127.0.0.1` |

## Routes

| Path | Page |
| --- | --- |
| `/`, `/designs` | The designs of the library, with each model's state, the parts in the plan and what to do next |
| `/designs/new` | New design: code, name, intended use, optional `.FCStd`; creates, copies the file into the library, imports |
| `/designs/:code` | The model view: no model (attach), not imported (import), or the part list beside the 3D viewer, and the part panel once a part is selected |
| `/designs/:code/reconcile`, `/designs/:code/cut-list` | Inside the shell; placeholders until the other branch is merged |
| `/designs/:code/cut-list/print` | No shell; placeholder |
| `/dev/ui`, `/dev/viewer` | The test pages |
| anything else | Says there is no page there, with links |

**The viewer.** Parts at rest in `part` with `part-edge` edges; one selected: it in `part-selected`, the rest in `part-dim` with `part-edge-dim` edges; while its group is shown, the same-shape parts in `part-match`; a selected part hidden inside others drawn through them in outline (D23: `part-selected` lines at `viewer-line-selected`, drawn only where something is in front); solids with no ID as dashed `accent-text` outlines, never selectable (D24). Flat fills, no lights. The camera frames the drawing's vertices tightly once the canvas has its size; "Fit model" frames the selection if there is one, "Reset view" goes back to the first view; when the canvas changes size and the view has not been moved since, it is framed again. A part still to adopt is drawn but cannot be selected. The canvas is not a Tab stop: the part list is the keyboard path, and closing the panel puts focus back on the part's row.

**The part panel.** Each edit is its own command, sent when a choice is made (material, kind, grain, parameter) or when "Save" is pressed (rough size, typed length); the panel shows the record the server answers, and a refusal under the field it concerns, in the server's words.

## Running it

Two processes: the Crafter server and Vite. The server needs a library: `CRAFTER_LIBRARY` (a real one, outside this repository, D4) or `CRAFTER_TEMP_LIBRARY=1` (a throwaway one, deleted when the server stops); `CRAFTER_DEV_ROUTES=1` adds `/dev/viewer`'s fixture routes.

```
CRAFTER_TEMP_LIBRARY=1 CRAFTER_DEV_ROUTES=1 node apps/server/src/main.ts   # http://127.0.0.1:4310
pnpm --filter @crafter/web dev                                             # http://127.0.0.1:5173/
```

To open a throwaway library that already holds designs, start the server with `CRAFTER_DEMO_DESIGNS=1` as well: it adds the hex pendant, the twist floor lamp, the arc floor lamp, the wave shelf and the square beam pendant from `fixtures/`, each imported and adopted (`apps/server/README.md`, "The demo designs"). They appear in the designs list within a few seconds of the start.

```
CRAFTER_TEMP_LIBRARY=1 CRAFTER_DEMO_DESIGNS=1 node apps/server/src/main.ts
```

With a real library the server does not stamp model files yet (`stamping-disabled`, roadmap V1.4); everything on these screens works without stamping.

| Variable | Default | Read by | What it does |
| --- | --- | --- | --- |
| `CRAFTER_SERVER_PORT` | `4310` | `vite.config.ts` | Where `/api` is proxied; the same variable sets the server's port |
| `CRAFTER_WEB_PORT` | `5173` | `vite.config.ts` | Vite's own port (strict: a taken port fails, it does not move on) |

`/dev/ui` works without the server. `/dev/viewer` without it says the server does not answer.

```
pnpm --filter @crafter/web build     # into apps/web/dist
pnpm --filter @crafter/web preview   # serves the build at http://127.0.0.1:4173/dev/ui (no /api proxy)
```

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
| `e2e/designs.spec.ts` | A design created without a model (refusals of a bad code, no name, a code taken); back, forward and reload; the list's row; a model attached through the model view's file chooser, a file that is not one refused, imported (the starter's three unlinked solids counted on Reconcile); the placeholders; the design details dialog (a refused moisture content, saved, kept, focus back on its opener); a design whose 28 parts went missing (set up through `createDesign`, `attachModel`, `importModel`, `adoptParts`, `attachModel` of the pinwheel lamp), the H5 panel; the list and the new design page at phone width; every request to 127.0.0.1 |
| `e2e/model.spec.ts` | The hex pendant created through the form with the real file field and imported; 28 parts in the scene before adoption, adopted through the server's `adoptParts` (the reconcile screen is another branch's), 28 in the list; list to viewer and a real canvas click back (paints read from the scene); focus back on the row on close; the canvas never a Tab stop; material and grain set and kept across a reload; the refused rough size in the server's words; the LED strip's length from `led_len`, 2068.1 mm, kept; the group of five shown in the match paint, confirmed, P-004 split out through its dialog; phone width; every request to 127.0.0.1 |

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
