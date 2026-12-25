# Crafter

A single-user local tool for designing wooden light fittings and turning each design into a plan complete enough to build from. FreeCAD owns the 3D geometry; Crafter owns everything else about the plan.

## Read before doing anything

1. `docs/guidelines.md` — binding. Stack, data ownership, schema conventions, bridge contract, coding rules, definition of done.
2. `docs/handover.md` — where the project stands, what is proven, what is not, and the next tasks.
3. `docs/requirements.md` — what the tool must do (FR-01 to FR-61).
4. `packages/ui/design-system/README.md` — how everything must look.
5. `roadmap/V1.md` — the current plan, task status and open decisions. `roadmap/V0.md` records what the first version built and found.

`docs/README.md` indexes every document and says when each one changes.

If a request conflicts with `docs/guidelines.md`, say so and ask before deviating. If a decision in it changes, update the file in the same change.

## Current state

Phase 0 (V0) is built. V1 is in progress. The pnpm workspace exists with six workspaces. `packages/schema` has the first nine tables, two migrations, seeds and the released-revision triggers. `packages/ui` has 33 of the design system's controls as React components, each tested against its preview; `apps/web` shows them at `/dev/ui`. `packages/bridge` runs `freecadcmd` jobs: `import` writes `geometry.json` and `parts.glb` and lists what a model breaks; `stamp` sets or clears IDs in a model file. No real model is stamped until the owner has checked a stamped file in FreeCAD's interface (`roadmap/V1.md`, V1.4). `apps/server` creates designs, attaches and imports a model, computes the reconciliation, adopts parts that already carry IDs, and settles the rest by stamping: confirming unlinked solids, reassigning or deleting a part, resolving a duplicated ID (`POST /api/commands/<name>`). It reads and edits a part's record (material, kind, grain, rough size, length source, identical groups) and computes the cut list with its print data. The server stamps only in a temporary library until the owner's check; `packages/domain` holds the reconcile rules. It needs a library: `CRAFTER_LIBRARY`, or `CRAFTER_TEMP_LIBRARY=1` for a throwaway one. `/dev/viewer` draws the hex pendant from a FreeCAD import. With `CRAFTER_DEMO_DESIGNS=1` a temporary library opens with five designs taken from `fixtures/` through the real commands: the hex pendant, the twist floor lamp, the arc floor lamp, the wave shelf and the square beam pendant. `apps/web` is the application: the designs list, creating a design, and per design the model view with its 3D viewer (parts and layers can be shown and hidden) and part panel, the reconcile screen, and the cut list on screen and as a printable A4 sheet. One browser test walks the whole slice from an empty library to a printed cut list. The task list and its status are in `roadmap/V1.md` section 4.

## Rules that are easy to break

- Only the server writes the database. Only the bridge writes a `.FCStd`, and only to stamp IDs or set parameters. Never hand-edit the contents of a `.FCStd`.
- A part is identified only by its `CrafterId`. Never by FreeCAD object name, label or visibility.
- Every fact has one home. Sizes come from the model and are never typed in. Derived values are computed, not stored.
- Never parse `freecadcmd` stdout, and never trust its exit code: a script that crashes still exits 0. Jobs take a JSON job file (path in `CRAFTER_JOB`) and write a JSON result file; only that file says whether a job worked.
- Never name a FreeCAD script after a Python module (`build.py`, `json.py`): FreeCAD imports the module instead and the script silently does nothing.
- Colours, type, spacing and radius come only from design-system tokens. No literal hex values or pixel sizes in components.
- Units are in names: `length_mm` in the database, `lengthMm` in TypeScript.
- A merged migration is never edited. Nothing under a `revisions/` folder is ever edited.
- Work on a branch, against `fixtures/` and a temporary library. Never against a real library folder.

## Commands

All three must pass before any change is called done:

```
pnpm lint        # ESLint, then Prettier in check mode
pnpm typecheck
pnpm test        # Vitest, then the browser tests on the installed Google Chrome
                 # one workspace: pnpm test:unit --project <name>
                 # CRAFTER_SKIP_E2E=1 skips the browser tests; CRAFTER_SKIP_FREECAD=1 skips the FreeCAD tests
```

`pnpm start` runs the application: it builds the web app and serves it with the API from one process at http://127.0.0.1:4310/. It needs a library (`CRAFTER_LIBRARY`, or `crafter.local.json`, or `CRAFTER_TEMP_LIBRARY=1` for a throwaway one).

`pnpm install` first, on Node 26 (it refuses any other). `pnpm format` rewrites files to Prettier's style. Prettier does not touch Markdown, the design-system snapshot, `fixtures/` or `spikes/`.

FreeCAD fixture check (works today, needs FreeCAD 26.3.x):

```
FREECAD_USER_HOME="$(mktemp -d)" CRAFTER_FIXTURE="$PWD/fixtures/hex-pendant/hex_pendant_test.FCStd" /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd fixtures/hex-pendant/generator/verify.py
# then read fixtures/hex-pendant/verify.log: last line must be PASS
```

`freecadcmd` is inside the FreeCAD app bundle and not on the PATH. `FREECAD_USER_HOME` keeps the run away from the owner's FreeCAD settings. Tools and versions on the machine are in `docs/environment.md`.

## Working style

- The owner is a solution architect. Be direct and technically precise; state trade-offs with their parameters; do not soften findings.
- Say plainly what was tested and what was not.
- Name the requirement a change serves (for example `FR-55`) in the commit message.
- Ask before adding a dependency that is not in `docs/guidelines.md` section 3.
- Subagents run on Opus 5.5 at most, at high effort at most, never on Fable (`docs/handover.md` section 10.1).
- A change is not done until every document it makes untrue is corrected. One topic per file; no catch-all documents (`docs/handover.md` section 10.2).
