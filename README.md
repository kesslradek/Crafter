# Crafter

Plans complete enough to build from.

Crafter is a single-user local tool for designing wooden light fittings. FreeCAD holds the 3D model; Crafter holds materials, joints, steps, checks, layers, placeholders and notes, and refuses to release a plan while anything is missing.

The first version, V0, is the foundation: the workspace, the database schema, the bridge to FreeCAD with its `import` job, and the first interface components. Nothing in it edits a plan yet. What it built is in `roadmap/V0.md`; what comes next is in `roadmap/V1.md`.

## Contents

| Path | What |
| --- | --- |
| `CLAUDE.md` | Instructions for Claude Code. Loaded automatically. |
| `docs/guidelines.md` | Technology, data and development guidelines. Binding. |
| `docs/requirements.md` | Functional requirements FR-01 to FR-61, release gate, delivery order |
| `docs/handover.md` | State at the end of planning: decisions, what is proven, and the standing instructions for Claude Code |
| `docs/README.md` | Index of every document |
| `docs/environment.md` | Tools, versions and paths on the development machine |
| `roadmap/V0.md`, `roadmap/V1.md` | Plan and task status, one file per version |
| `apps/server/` | The Hono API. The only writer of the database |
| `apps/web/` | The React client |
| `packages/schema/` | Database tables, migrations and seeds for one library |
| `packages/domain/` | Pure rules over plain data. Empty until Phase 2 |
| `packages/bridge/` | Runs FreeCAD headless: the `import` job writes `geometry.json` and `parts.glb` |
| `packages/ui/` | Components that follow the design system |
| `packages/ui/design-system/` | Snapshot of the Crafter design system: tokens, fonts, icons, wood pictograms, grain swatches, reference controls. The IBM Plex fonts are under the SIL Open Font License 1.1, in `fonts/LICENSE.txt` |
| `fixtures/hex-pendant/` | Reference FreeCAD model with 28 identified parts, its expected parts list, and the scripts that build and verify it |
| `fixtures/pinwheel-lamp/` | Small FreeCAD model with no part IDs, plus STEP and GLB exports |
| `fixtures/twist-floor-lamp/`, `fixtures/arc-floor-lamp/`, `fixtures/wave-shelf/`, `fixtures/square-beam-pendant/` | Four more reference models with part IDs, built from pictures of designs the owner saved: two floor lamps, a slatted wall shelf and a hanging frame of four oak beams. With the hex pendant they are the demo designs of a throwaway library (`apps/server/README.md`) |
| `eslint.config.test.ts`, `**/src/.lint-probes/` | The kept test that the lint rules guarding the architecture still reject what they must: deliberate violations in dot-folders that `pnpm lint` and `pnpm typecheck` skip, linted by the test against `eslint.config.js`. Part of `pnpm test` |
| `docs/spikes/` | The written result of each spike |
| `spikes/` | Scripts that repeat a spike, and the planning-phase browser reader |

## Getting started

**To use Crafter:**

1. `pnpm install`, on Node 26.
2. Name your library folder once, outside this repository and inside something that is backed up: write `{ "libraryFolder": "/absolute/path/to/your/library" }` into `crafter.local.json` at the repository root (git ignores that file), or set `CRAFTER_LIBRARY` to the same path. A missing or empty folder becomes a new library.
3. `pnpm start`. It builds the web app (about a second), starts the server on `127.0.0.1:4310` and prints the one address to open: `http://127.0.0.1:4310/`. Ctrl-C stops it. Without a library set it refuses and says what to set; `CRAFTER_TEMP_LIBRARY=1 pnpm start` gives a throwaway library instead, deleted at the stop, and is the only kind in which Crafter writes IDs into model files for now (`apps/server/README.md`). `CRAFTER_SERVER_PORT` chooses another port.

**To work on Crafter:**

1. `pnpm install`, on Node 26.
2. `pnpm lint`, `pnpm typecheck` and `pnpm test` must all pass. The tests start FreeCAD and Google Chrome.
3. In development the server and Vite run as two processes, with Vite reloading the client as it changes (`apps/web/README.md`, "Running it").
4. Open the folder in VS Code and start Claude Code. It reads `CLAUDE.md` first.
5. Work from `roadmap/V1.md`: section 3 lists the decisions, section 4 the tasks and their status.

## Requirements on the machine

- FreeCAD 26.3.x. The fixtures were saved by 1.1.3 and are read by 26.3.0
- Node.js 26 (`.nvmrc`) and pnpm 12
- Google Chrome, for the browser tests

Details are in `docs/environment.md`.
