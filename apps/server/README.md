# @crafter/server

What the Crafter server is, how to configure and start it, its routes and how it is tested. Last true on 24 December 2026, after roadmap tasks V1.1 (library, design and draft revision), V1.2 (`import` as a command) and V1.3 (reconcile rules).

The Hono API: reads, commands, the bridge job queue and, later, PDF rendering (guidelines section 8). It is the only writer of the database. It opens one library folder, the owner's (roadmap V1, D4), and keeps designs, their draft revision and their model file there.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/bridge`. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9). The database is reached only through `@crafter/schema`, which also re-exports Drizzle's query operators, so this workspace has no dependency of its own on `drizzle-orm`.

## Configuration

**The library folder (D4).** The repository is public, so the folder's path is never written into it. The server takes the first that is set:

1. `CRAFTER_LIBRARY`: the absolute path of the library folder.
2. `crafter.local.json` at the repository root, which `.gitignore` excludes: `{ "libraryFolder": "/absolute/path/to/library" }`.

If neither is set the server refuses to start and prints what to set. A relative path, or a folder inside the repository, is refused too. A missing or empty folder becomes a new library on first start (`createLibrary`); a folder that holds other files and no `crafter.db` is refused, so nothing of the owner's is mixed into it. An existing library is opened with `openLibrary`, which copies `crafter.db` into `backups/` before running pending migrations; each of its refusals (a database opened by a newer Crafter, an edited migration, a skipped migration, a broken link after migrating, no WAL on a network drive) is one start-up message that says what to do, and the server exits 1.

`CRAFTER_TEMP_LIBRARY=1` uses a throwaway library under the system temporary folder instead, deleted when the server stops. The browser tests use it. Setting it together with `CRAFTER_LIBRARY` is refused.

**The library's `settings.json`** (guidelines 5.2), optional: `freecad.commandPath` is the bridge's second choice for `freecadcmd` after `CRAFTER_FREECADCMD`, and `freecad.expectedMajorMinor` overrides the bridge's default `26.3`. `settings.example.json` at the repository root shows the shape. A file that does not parse stops the start.

| Variable | Default | What it does |
| --- | --- | --- |
| `CRAFTER_LIBRARY` | none | The library folder, absolute. See above |
| `CRAFTER_TEMP_LIBRARY` | off | Exactly `1`: a throwaway library instead |
| `CRAFTER_SERVER_PORT` | `4310` | Port on 127.0.0.1. Vite's development server proxies `/api` to the same variable's value |
| `CRAFTER_DEV_ROUTES` | off | Exactly `1` registers the development routes. Anything else, or unset, leaves them out: they answer 404 |
| `CRAFTER_FREECADCMD` | the macOS default | Which `freecadcmd` the bridge runs (`packages/bridge/README.md`) |

The server listens on `127.0.0.1` only (guidelines section 11). There is no setting for another address; LAN mode does not exist yet.

## Starting it

Node runs the TypeScript directly; there is no build step.

```
CRAFTER_LIBRARY="$HOME/Documents/Crafter library" node apps/server/src/main.ts
CRAFTER_TEMP_LIBRARY=1 CRAFTER_DEV_ROUTES=1 node apps/server/src/main.ts    # throwaway, with /dev/viewer
```

It prints its address and the library it opened. Ctrl-C (SIGINT) or SIGTERM stops it: it waits for a running FreeCAD job and a backup in progress to end, closes the database and deletes any temporary library. If the port is taken it says so and exits 1; it never stops another program.

**Nightly backups** (guidelines section 11). With a real library the server copies `crafter.db` into `backups/crafter-YYYY-MM-DD-nightly.db` with SQLite's online backup function: on start if today's (UTC) copy is missing, and it checks again every hour while it runs, so there is one copy a day however often the server restarts. The newest 14 are kept. The copies taken before a migration (`crafter-<time>-before-migration.db`) have another name and are never deleted by the rotation. A failed backup is logged and tried again an hour later. No scheduling library: a timer (`src/nightly-backup.ts`, clock injected for tests).

## URL convention

- **A read** is `GET /api/...`, named for what it returns. It changes nothing.
- **A command** is `POST /api/commands/<commandName>`: a named action on the plan (guidelines 8, rule 2), validated with Zod and run in one transaction. The body is JSON, except `attachModel`, which carries a file and is `multipart/form-data`. No generic "update row" endpoint exists.
- A design is named by its code (`HX-001`) everywhere in the API, never by its database id.
- Every answer is `{ ok: true, ... }` or the failure `{ ok: false, reason, message, issues?, bridgeReason? }` (`apiFailureSchema`). `reason` is a closed set (`apiFailureReasons`) and the HTTP status follows from it (`statusOfReason` in `src/http.ts`): 400 a route input that does not parse, 404 an unknown route or design, 409 a conflict with the plan's state, 413 an upload over 256 MiB, 422 a file that is not what it should be, 502 the bridge failed, 500 a bug. `message` is for a person; the interface may write its own sentence from `reason`.

The request and response shapes live in `@crafter/schema/api` (`packages/schema/src/api.ts`), so the server builds and the client parses the same contract.

## Routes

| Route | What it does |
| --- | --- |
| `GET /api/health` | `{ ok, layerCount, freecadMajorMinor, devRoutes }` |
| `GET /api/designs` | Every design: code, name, intended use, folder, creation time, draft number, whether a model is attached |
| `GET /api/designs/:code` | One design, its draft revision (number, status, model hash, FreeCAD version), its parameters from the last import, and `model: { state, fileSha256 }`: the model file hashed now against the revision (`none`, `not-imported`, `changed-since-import`, `imported`). This is the read that says the model changed since the last import |
| `POST /api/commands/createDesign` | `{ code, name, intendedUse? }`. The design, its first draft revision and its folder, in one transaction. Answers as `GET /api/designs/:code` |
| `POST /api/commands/attachModel` | Form fields `designCode`, `file`. The file becomes `<folder>/model/model.FCStd` and its SHA-256 the draft revision's model hash |
| `POST /api/commands/importModel` | `{ designCode }`. Runs the bridge's `import` on the model into `<folder>/derived/`; sets the draft's model hash and FreeCAD version, rebuilds the parameter cache, reports `parameterChanges`. Writes no part |
| `GET /api/designs/:code/reconciliation` | The last import against the plan, computed on the spot (`reconcile` in `@crafter/domain`), never stored: `{ designCode, modelState, importedSha256, reconciliation }` |
| `POST /api/commands/adoptParts` | `{ designCode, codes }`. Parts found with IDs the plan does not know become parts of the draft, with their codes, mapped hints and stored geometry; the code counter is raised past them |
| `GET /api/dev/fixtures/:fixture/parts` | Development (P0.8). The hex pendant's parts from `geometry.json` |
| `GET /api/dev/fixtures/:fixture/parts.glb` | Development (P0.8). Its `parts.glb` |

**`createDesign`.** The code is two to four capital letters, a hyphen and three digits, 001 to 999 (`designCodePattern`; the database checks the same rule). It is unique and permanent. The design's folder is `designs/<code>-<slug of the name>` (`designs/HX-001-hex-pendant`), or `designs/<code>` when the name gives no slug; the slug is lower-case ASCII, accents dropped, at most 40 characters. **The folder is named once, at creation, and never renamed**: its path is stored on the design, relative to the library (`design.folder_path`), so a later change of name leaves the folder where it is and nothing in the database or on disk has to move. A folder already present with no design behind it is refused (`design-folder-exists`), never taken over. Refusals: `invalid-request` 400, `design-code-taken` 409, `design-folder-exists` 409.

**`attachModel`.** The browser cannot give the server a file path, so the model arrives as bytes. It must be a zip archive whose central directory lists `Document.xml` at the top level, which every `.FCStd` is; nothing else in it is interpreted (whether FreeCAD can open it is the import's finding). The bytes are written beside the model under a temporary name first; then, in one transaction: the draft revision's `model_sha256` becomes the new hash and its `freecad_version` is cleared (the file is not imported yet), the parameter cache of the old model is deleted (its foreign key ties it to the old hash), the model being replaced is copied to `model/backup/model-<time>.FCStd`, the old model's `derived/` cache is deleted, and the new file is renamed into place. A failure at any step rolls the rows back. Attaching the same bytes again changes nothing. Attach backups are not rotated: they are kept until the owner removes them. Refusals: `design-not-found` 404, `not-a-freecad-model` 422, `revision-not-draft` 409, `import-running` 409, `payload-too-large` 413.

**`importModel`** (V1.2, FR-61). Refuses a design without a draft before FreeCAD starts (`revision-not-draft`), and one without a model file (`no-model`, 409). The job writes into a staging folder `derived/.import-<id>/`; only an import that is accepted is moved into `derived/`, inside the transaction that records it, so `derived/` always describes the revision's model or nothing. In that transaction: the parameters about to be replaced are read and compared with the new ones by name (`parameterChanges`: added, changed, removed, each with its value and unit), then the old rows are deleted, the revision's `model_sha256` and `freecad_version` (`26.3.0`, the first three parts of `App.Version()`) are set, and the new rows inserted, in the order the composite foreign key requires. Importing the same file again writes nothing (`isModelUnchanged: true`) and leaves `derived/` byte-identical. One import at a time per design: a call while one runs shares its result, and `attachModel` refuses meanwhile (`import-running`). The import writes no `plan_object`, `part` or `part_geometry` row: what it found is the input to reconciliation (V1.3).

A `Params` cell Crafter has no column for refuses the whole import with `unsupported-parameter` (422) and `parameterName`: a unit other than `mm`, `deg` or none (`mm^2`, `kg`, …), or a cell with no number. Nothing is kept.

Every typed failure of the bridge arrives as `reason: 'import-failed'` with `bridgeReason` set to the bridge's own reason (`bridgeImportFailureReasons` in `@crafter/schema/api`; when each happens is in `packages/bridge/README.md`): 422 when the model is at fault (`model-not-found`, `model-unreadable`, `duplicate-ids`, `model-changed`), 502 otherwise (`freecad-not-found`, `version-mismatch`, `timeout`, `no-result-file`, `invalid-result`, `script-error`, `unexpected-exit`, `invalid-input`). `duplicate-ids` also carries `duplicates`: every duplicated ID with every object that carries it. Because a stopped import writes no `geometry.json`, the server records the stop in `derived/import-stop.json` with the model's hash, for the reconciliation read; an accepted import removes it.

**The reconciliation read** (V1.3, guidelines 7.4, FR-61). Its input is the draft's parts with their `part_geometry` rows, and the last import: `derived/geometry.json`, parsed with the bridge's own schema and mapped field by field onto the domain's types, or `derived/import-stop.json` when the last import stopped on duplicated IDs for the file as it is now. The output is described in `packages/domain/README.md`. `modelState` says whether the file changed since the import the findings describe. Refusals: `no-model` 409; `not-imported` 409 when the revision's model has not been imported, or `derived/` is missing, unreadable, written by another bridge version, or of another model (derived data is disposable: importing again rebuilds it); `revision-not-draft` 409.

**`adoptParts`** (V1.3, FR-58). The one reconcile command that needs no write to the model: a first import of a model that already carries IDs (the hex pendant's `P-001` to `P-028`). In one transaction it recomputes the reconciliation, refuses unless every requested code is in `toAdopt` with a valid part code (`not-adoptable` 409, the codes in `issues`), the model is the one imported (`model-changed-since-import` 409) and the import did not stop (`import-stopped` 409); then, per code in code order, inserts the `plan_object` and `part` rows and the `part_geometry` row of what the import found, and raises the code counter (`recordExistingCode`). Hints are mapped where they map (guidelines section 4: read once, at adoption): the layer by code, case and spaces ignored; the material by name against the seeded materials, the same way; the kind when it is one of `made`, `bought`, `natural`. A hint that does not map does not stop the adoption: the part goes on the `wood` layer, with kind `made`, or with no material, and `unmapped` lists each such field with the hint and what was stored. The hex pendant's kind hints are `part` and `placeholder`, so all 28 are reported.

**Where the remaining reconcile commands slot in.** `confirmUnlinkedSolids`, `reassignPart`, `resolveDuplicateId` and `deletePart` (V1.7) need the bridge's `stamp` job. `src/reconcile.ts` exports what they need: `loadReconcileInput` (the preconditions and the findings), `insertPart`, `partGeometryValues` (the stored geometry from a `geometry.json` part) and `planPartsOf`. A command allocates codes with `allocateCode` in the list's order (D10), runs `stamp` under guidelines 7.3, runs `importModel`, then records the parts and their geometry. **Not settled yet: when a changed or moved part's stored geometry is brought up to date.** D6 says a changed part needs no acknowledgement, but nothing in V1.1 to V1.3 rewrites `part_geometry` after adoption, so a part stays "shape changed" at every import until a command records its new geometry. The report that comes with this change proposes the options.

**Draft only.** Every command finds the design's draft revision itself and refuses with `revision-not-draft` (409) when the latest revision is released or superseded (guidelines 8, rule 4). The database triggers of `packages/schema` refuse again if that check is bypassed; `src/designs.test.ts` shows both. A design has at most one draft: `createDraftRevision` refuses a second (`draft-exists`) and the unique index `revision_one_draft_per_design` refuses again.

**The development routes** (P0.8) import a committed fixture into a temporary library of their own, never into the configured library: the first request copies `fixtures/hex-pendant/hex_pendant_test.FCStd` into it and runs `import` on the copy, once; every later request shares that result. Nothing under `fixtures/` is written.

## What exists

| Path | What it is |
| --- | --- |
| `src/main.ts` | The entry: configuration, library, bridge, backups, development routes, listen, stop |
| `src/app.ts` | `createApp(options)`: health, the development routes, not-found and error answers. No network; tests call `app.request()` |
| `src/design-routes.ts` | The design reads and commands |
| `src/designs.ts` | `createDesign`, `attachModel`, the reads, and the draft check every command uses |
| `src/model-import.ts` | `importModel`: the per-design queue, staging, parameters, the stop file |
| `src/parameter-values.ts` | A `parameter` row's value and unit |
| `src/reconcile.ts` | The reconciliation read and `adoptParts`: `geometry.json` and the plan mapped onto `@crafter/domain` |
| `src/design-files.ts` | A design's folder and files, the slug, the `.FCStd` check, hashing |
| `src/http.ts` | The failure answer, the status of each reason, input validation |
| `src/library-location.ts` | Which library folder (D4) |
| `src/start-library.ts` | Creating or opening it, the start-up messages, `settings.json` |
| `src/nightly-backup.ts` | The nightly copies |
| `src/config.ts` | Port and development routes from the environment |
| `src/temp-library.ts` | A throwaway library under the system temporary folder |
| `src/fixture-import.ts` | Development only: the fixture import |

## Tests

Every test makes its own temporary library; none touches the repository or a real library.

- `src/designs.test.ts`: a design created, a model attached, the app torn down and rebuilt on the same folder with both still there; a second draft refused by the command layer and by the unique index; malformed codes, a duplicate code, a folder left by hand, non-FCStd uploads (a PNG, zips without a top-level `Document.xml`, an empty and a truncated file), a missing file field, an oversized upload, malformed JSON, each a typed 4xx; a released revision refused by the command layer and, with the check bypassed, by the trigger.
- `src/start-library.test.ts`: the library location rules, creating and reopening, refusing a non-empty folder, a tampered and a newer database, one message per refusal, `settings.json`, and the backups: one a day, 14 kept over 20 days, before-migration copies untouched, the timer, a failure reported and not thrown.
- `src/model-import.test.ts`, with a stand-in for the bridge: what an import keeps and reports, a model saved again in place (`changed-since-import`, then the parameter changes), the same model twice writing nothing, concurrent calls sharing one run while `attachModel` waits, unsupported parameters, no model, an unknown design, a released revision refused before FreeCAD starts and by the trigger with the check bypassed, and each of the twelve bridge failure reasons arriving as itself with its status; a missing `freecadcmd` from the real bridge.
- `src/freecad.test.ts`, with FreeCAD: the hex pendant imported twice (byte-identical `derived/`, no plan row changed, 36 parameters), a variant with `ring_af` at 800 mm saved over the model (new hash, rows replaced, `ring_af` and the four cells computed from it reported), a wrong expected version, a 50 ms timeout, a zip FreeCAD cannot read, and two IDs each on two objects.
- `src/reconcile.test.ts`, with a stand-in for the bridge: the read before an import and after `derived/` is deleted, with the file changed since, and writing nothing; `adoptParts` mapping hints (and reporting those that do not map), storing geometry and raising the counter, after which every adopted part is unchanged; refusing codes not to adopt, an empty or malformed list, a model changed since import, a released revision (and the trigger with the check bypassed); a later import compared with what was adopted (moved by 50 mm, reshaped, missing).
- `src/freecad.test.ts`, V1.3 with FreeCAD: the hex pendant against an empty plan gives 28 to adopt and nothing else (five identical-part groups proposed); after `adoptParts`, 28 unchanged and the next code `P-029`; after `ring_af` is set to 800 mm, 23 parts shape changed (the six ring segments 45 × 60 × 473.427 mm before, 531.162 mm after, centres 50.15 mm out), the three grippers moved 50 mm, the canopy and the driver unchanged; the pinwheel lamp gives 6 unlinked solids with the four planks sharing a shape; a duplicated ID gives only the stop and `adoptParts` is refused; a missing part recorded with a plank's geometry is offered all four planks; an empty `CrafterId` is listed to adopt with `hasValidCode: false` and cannot be adopted.
- `src/app.test.ts`, `src/config.test.ts`: health and the development routes (P0.8); with FreeCAD, the fixture import. `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD part, as in the bridge.

The browser tests start this server themselves, with `CRAFTER_TEMP_LIBRARY=1`: see `apps/web/README.md`.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project server`.
