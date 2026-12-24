# @crafter/server

What the Crafter server is, how to configure and start it, its routes and how it is tested. Last true on 24 December 2026, after roadmap tasks V1.1 (library, design and draft revision), V1.2 (`import` as a command), V1.3 (reconcile rules) and the commands of V1.7 (the reconcile commands that write the model, and D11).

The Hono API: reads, commands, the bridge job queue and, later, PDF rendering (guidelines section 8). It is the only writer of the database. It opens one library folder, the owner's (roadmap V1, D4), and keeps designs, their draft revision and their model file there.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/bridge`. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9). The database is reached only through `@crafter/schema`, which also re-exports Drizzle's query operators, so this workspace has no dependency of its own on `drizzle-orm`.

## Configuration

**The library folder (D4).** The repository is public, so the folder's path is never written into it. The server takes the first that is set:

1. `CRAFTER_LIBRARY`: the absolute path of the library folder.
2. `crafter.local.json` at the repository root, which `.gitignore` excludes: `{ "libraryFolder": "/absolute/path/to/library" }`.

If neither is set the server refuses to start and prints what to set. A relative path, or a folder inside the repository, is refused too. A missing or empty folder becomes a new library on first start (`createLibrary`); a folder that holds other files and no `crafter.db` is refused, so nothing of the owner's is mixed into it. An existing library is opened with `openLibrary`, which copies `crafter.db` into `backups/` before running pending migrations; each of its refusals (a database opened by a newer Crafter, an edited migration, a skipped migration, a broken link after migrating, no WAL on a network drive) is one start-up message that says what to do, and the server exits 1.

`CRAFTER_TEMP_LIBRARY=1` uses a throwaway library under the system temporary folder instead, deleted when the server stops. The browser tests use it. Setting it together with `CRAFTER_LIBRARY` is refused.

**Model files are written only in a temporary library.** Until the owner has checked a stamped file in FreeCAD's interface (roadmap V1.4, spike S6), `main.ts` gives the reconcile commands the bridge's `stamp` only when the library is temporary, which holds uploaded copies. With a real library every command that would stamp answers `stamping-disabled` (403) and writes nothing; `deletePart` of a part missing from the model, which needs no stamp, still works. Lifting this is one line in `main.ts`. There is no setting for it, on purpose.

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
- Every answer is `{ ok: true, ... }` or the failure `{ ok: false, reason, message, issues?, bridgeReason? }` (`apiFailureSchema`). `reason` is a closed set (`apiFailureReasons`) and the HTTP status follows from it (`statusOfReason` in `src/http.ts`): 400 a route input that does not parse, 403 model files are not written in this library, 404 an unknown route, design or part, 409 a conflict with the plan's state, 413 an upload over 256 MiB, 422 a file that is not what it should be, 502 the bridge failed, 500 a bug. `import-failed` and `stamp-failed` take the status of the bridge's own reason instead (422 or 502). `message` is for a person; the interface may write its own sentence from `reason`.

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
| `GET /api/designs/:code/reconciliation` | The last import against the plan, computed on the spot (`reconcile` in `@crafter/domain`), never stored: `{ designCode, modelState, importedSha256, reconciliation, modelCheck }` |
| `POST /api/commands/adoptParts` | `{ designCode, codes }`. Parts found with IDs the plan does not know become parts of the draft, with their codes, mapped hints and stored geometry; the code counter is raised past them |
| `POST /api/commands/confirmUnlinkedSolids` | `{ designCode, objectNames }` (V1.7). Unlinked solids get the next codes, in the list's order (D10): stamped, imported, recorded as parts. Answers `{ assigned, unmapped, modelSha256, modelBackupPath }` |
| `POST /api/commands/reassignPart` | `{ designCode, code, objectName }` (V1.7). A missing part's code is stamped onto an unlinked solid (D9); its record stays, its stored geometry becomes the solid's |
| `POST /api/commands/deletePart` | `{ designCode, code }` (V1.7). The part's record leaves the draft; a part still in the model also loses its ID there. The code is never handed out again |
| `POST /api/commands/resolveDuplicateId` | `{ designCode, crafterId, keepObjectName }` (V1.7). For an import stopped on duplicated IDs: the ID is cleared from every other object carrying it (D7), and the model imported again. Answers `remainingDuplicates` |
| `GET /api/dev/fixtures/:fixture/parts` | Development (P0.8). The hex pendant's parts from `geometry.json` |
| `GET /api/dev/fixtures/:fixture/parts.glb` | Development (P0.8). Its `parts.glb` |

**`createDesign`.** The code is two to four capital letters, a hyphen and three digits, 001 to 999 (`designCodePattern`; the database checks the same rule). It is unique and permanent. The design's folder is `designs/<code>-<slug of the name>` (`designs/HX-001-hex-pendant`), or `designs/<code>` when the name gives no slug; the slug is lower-case ASCII, accents dropped, at most 40 characters. **The folder is named once, at creation, and never renamed**: its path is stored on the design, relative to the library (`design.folder_path`), so a later change of name leaves the folder where it is and nothing in the database or on disk has to move. A folder already present with no design behind it is refused (`design-folder-exists`), never taken over. Refusals: `invalid-request` 400, `design-code-taken` 409, `design-folder-exists` 409.

**`attachModel`.** The browser cannot give the server a file path, so the model arrives as bytes. It must be a zip archive whose central directory lists `Document.xml` at the top level, which every `.FCStd` is; nothing else in it is interpreted (whether FreeCAD can open it is the import's finding). The bytes are written beside the model under a temporary name first; then, in one transaction: the draft revision's `model_sha256` becomes the new hash and its `freecad_version` is cleared (the file is not imported yet), the parameter cache of the old model is deleted (its foreign key ties it to the old hash), the model being replaced is copied to `model/backup/model-<time>.FCStd`, the old model's `derived/` cache is deleted, and the new file is renamed into place. A failure at any step rolls the rows back. Attaching the same bytes again changes nothing. Backups follow the bridge's convention (V1.7): named `model.<YYYYMMDD-HHMMSS-mmm>[-n].FCStd` (UTC) by the bridge's `modelBackupFileName`, and after a successful attach the backups of the model beyond the last five are deleted with the bridge's `modelBackupsToRemove`, the same rule the stamp applies, so one rotation covers both writers. Any other file in `backup/`, including attach backups in the earlier `model-<time>.FCStd` naming, is never touched. A failed attach deletes no backup and removes the copy it made. Refusals: `design-not-found` 404, `not-a-freecad-model` 422, `revision-not-draft` 409, `import-running` 409, `design-busy` 409 (a reconcile command is writing the model), `payload-too-large` 413.

**`importModel`** (V1.2, FR-61). Refuses a design without a draft before FreeCAD starts (`revision-not-draft`), and one without a model file (`no-model`, 409). The job writes into a staging folder `derived/.import-<id>/`; only an import that is accepted is moved into `derived/`, inside the transaction that records it, so `derived/` always describes the revision's model or nothing. In that transaction: the parameters about to be replaced are read and compared with the new ones by name (`parameterChanges`: added, changed, removed, each with its value and unit), then the old rows are deleted, the revision's `model_sha256` and `freecad_version` (`26.3.0`, the first three parts of `App.Version()`) are set, and the new rows inserted, in the order the composite foreign key requires. Importing the same file again writes nothing (`isModelUnchanged: true`) and leaves `derived/` byte-identical. One import at a time per design: a call while one runs shares its result, and `attachModel` refuses meanwhile (`import-running`); while a reconcile command holds the design it is refused (`design-busy`). The import writes no `plan_object`, `part` or `part_geometry` row: what it found is the input to reconciliation (V1.3).

A `Params` cell Crafter has no column for refuses the whole import with `unsupported-parameter` (422) and `parameterName`: a unit other than `mm`, `deg` or none (`mm^2`, `kg`, …), or a cell with no number. Nothing is kept.

**D11: the plan takes note of new geometry at the next import of a changed model** (roadmap V1, D11; proceeding on the recommendation, not yet answered by the owner). When the bytes differ from the last import, the transaction that records the import first rolls every known part's stored geometry (`part_geometry`) forward to what the previous import found for it (`rollStoredGeometryForward` in `src/part-geometry.ts`), then replaces the parameters and, last, `derived/`. "The previous import" is the `geometry.json` in `derived/` when its model hash is the revision's recorded one (`lastRecordedImport`); when `derived/` was deleted there is none, and nothing is rolled forward. A part the previous import did not find keeps what it had. So a part shows as "shape changed" or "moved" for exactly one import: changed since the owner last imported. The same bytes again write nothing, so the change stays shown. The import a reconcile command runs after its stamp does **not** roll forward: a stamp changes no geometry, and rolling forward then would hide changes the owner has not seen yet. So a stamp neither shows nor hides a change. The cost D11 accepts: two imports of changed bytes in a row without looking lose the first list of changes. **To reverse D11**, remove the one call in `acceptImport` (`src/model-import.ts`) and the test "D11 …" in `src/reconcile-commands.test.ts`; nothing else depends on it.

Every typed failure of the bridge arrives as `reason: 'import-failed'` with `bridgeReason` set to the bridge's own reason (`bridgeImportFailureReasons` in `@crafter/schema/api`; when each happens is in `packages/bridge/README.md`): 422 when the model is at fault (`model-not-found`, `model-unreadable`, `duplicate-ids`, `model-changed`), 502 otherwise (`freecad-not-found`, `version-mismatch`, `timeout`, `no-result-file`, `invalid-result`, `script-error`, `unexpected-exit`, `invalid-input`). `duplicate-ids` also carries `duplicates`: every duplicated ID with every object that carries it. Because a stopped import writes no `geometry.json`, the server records the stop in `derived/import-stop.json` with the model's hash, for the reconciliation read; an accepted import removes it.

**The reconciliation read** (V1.3, guidelines 7.4, FR-61). Its input is the draft's parts with their `part_geometry` rows, and the last import: `derived/geometry.json`, parsed with the bridge's own schema and mapped field by field onto the domain's types, or `derived/import-stop.json` when the last import stopped on duplicated IDs for the file as it is now. The output is described in `packages/domain/README.md`. `modelCheck` (V1.7) is the import's "check my model" list, passed through as plain data: `unsupportedObjects` and `conventionFindings`, exactly as `geometry.json` has them, in the shapes of `@crafter/schema/api`; null when the import stopped, since a stop reports neither. The bridge owns what each code means and the suggested wording (`packages/bridge/README.md`); the API holds the client's copy of the two closed sets. `modelCheckOf` in `src/reconcile.ts` assigns the bridge's values to the API's types, so a code the bridge adds does not compile, and `src/model-check.test.ts` fails if the two sets of codes, or the fields of a finding, differ. `modelState` says whether the file changed since the import the findings describe. Refusals: `no-model` 409; `not-imported` 409 when the revision's model has not been imported, or `derived/` is missing, unreadable, written by another bridge version, or of another model (derived data is disposable: importing again rebuilds it); `revision-not-draft` 409.

**`adoptParts`** (V1.3, FR-58). The one reconcile command that needs no write to the model: a first import of a model that already carries IDs (the hex pendant's `P-001` to `P-028`). In one transaction it recomputes the reconciliation, refuses unless every requested code is in `toAdopt` with a valid part code (`not-adoptable` 409, the codes in `issues`), the model is the one imported (`model-changed-since-import` 409) and the import did not stop (`import-stopped` 409); then, per code in code order, inserts the `plan_object` and `part` rows and the `part_geometry` row of what the import found, and raises the code counter (`recordExistingCode`). Hints are mapped where they map (guidelines section 4: read once, at adoption): the layer by code, case and spaces ignored; the material by name against the seeded materials, the same way; the kind when it is one of `made`, `bought`, `natural`. A hint that does not map does not stop the adoption: the part goes on the `wood` layer, with kind `made`, or with no material, and `unmapped` lists each such field with the hint and what was stored. The hex pendant's kind hints are `part` and `placeholder`, so all 28 are reported.

### The reconcile commands that write the model (V1.7)

`src/reconcile-commands.ts`; guidelines 7.3 and 7.4, D6 to D11, FR-58, FR-61. Each follows the same order:

1. **Hold the design.** One model-writing command at a time per design (below).
2. **Read, write nothing.** The design, its draft, the reconciliation of the last import (`settledInput`: the model is the one imported and the import did not stop, except for `resolveDuplicateId`), the request checked against it, and the codes it will use.
3. **Stamp** through the bridge (`stampModel`), with the hash of the file the last import read as the expected hash. The bridge's safety steps apply (`packages/bridge/README.md`). Interface data: the bridge's default mode, `defaultInterfaceDataMode` in `packages/bridge/src/stamp.ts` (`carry-over`); the server never sets it and has no setting for it.
4. **Import the stamped file** into a staging folder (`stageImport`).
5. **One transaction:** record that import (no D11 roll-forward), write what the command decides, move the staged files into `derived/` last.

The database is written only in step 5, and only when the import read exactly the file the stamp wrote. **The rule this keeps: the model file and the plan never silently disagree.** A failure after the stamp leaves a model newer than the plan's last import: the design reads "changed since import", the reconciliation read still shows the old findings with that state, and the next import shows the difference as an ordinary finding the owner settles. Each command's message says what that will be.

| Failure at | `confirmUnlinkedSolids` | `reassignPart` | `deletePart` (part in the model) | `resolveDuplicateId` |
| --- | --- | --- | --- | --- |
| 2, a refusal | Nothing written. No code used up | Nothing written | Nothing written. A part another record points at is refused here (`part-referenced`), by trying the delete in a transaction that is rolled back | Nothing written |
| 3, the stamp refused or failed (`stamp-failed`) | Model byte-identical; nothing in the database; no code used up (the codes were only peeked) | Model byte-identical; nothing written | Model byte-identical; nothing written | Model byte-identical; nothing written |
| 4, the import fails, or reads another file than the stamp wrote | The model holds the new codes, the plan does not. Next import: they are listed **to adopt**; `adoptParts` records exactly the parts the confirmation would have (same codes, same hint mapping) and raises the counter | The model holds the code on the new solid. Next import: the part is found again, shown as shape changed or moved against the geometry it had (or unchanged) | The model lacks the code, the plan still has the part. Next import: the part is **missing** and the object unlinked (suggested to it, D9); `deletePart` again finishes it, with no stamp | The model has the ID cleared. Next import: either still stopped on the other codes, or reconciled |
| 5, the database write fails (`internal`, 500) | As 4; `derived/` untouched, since it moves last | As 4 | As 4 | As 4 |

**A crash between the stamp and the database write** leaves exactly the state of row 4: the file carries what was stamped, the plan has not recorded it, the counter has not moved. It is acceptable because nothing is lost or hidden: the next import shows the disagreement as findings with valid codes, and one command (`adoptParts`, or `deletePart` again) brings the plan to the state the interrupted command meant, with the same codes. While the plan has not recorded them, the codes cannot be handed out twice: every command refuses a model changed since its import, and a later `confirmUnlinkedSolids` numbers after the highest part code the model carries. What a crash inside the stamp's own swap leaves is the bridge's (one `.crafter-stamp-*.FCBak` beside the model, safe to delete). Making the file write and the database write one atomic step is not possible; this order makes every intermediate state one the reconciliation already describes.

**`confirmUnlinkedSolids`** `{ designCode, objectNames }`: every name must be an unlinked solid of the last import (`not-unlinked`, 409, names in `issues`), each once (400). The codes are the next the design has never handed out, in the list's order (D10), after the code counter and after the highest part code anywhere in the model (a model may carry IDs not yet adopted): `peekCodes` in `@crafter/schema`, which records nothing. In step 5 the counter is raised past that highest code (`recordExistingCode`), the codes are taken with `allocateCode` (checked equal to the stamped ones), and each part is inserted with its hints mapped as `adoptParts` maps them (`insertFoundPart`) and its geometry stored. Answers the codes in request order.

**`reassignPart`** `{ designCode, code, objectName }`: the part must be in the draft (`part-not-found`, 404) and missing from the model (`not-missing`, 409); the object must be an unlinked solid (`not-unlinked`). Any unlinked solid may be chosen; the suggestion by shape fingerprint is only shown (D9). Step 5 sets the part's stored geometry to the solid's; the `plan_object` and `part` rows, and everything linked to them, stay.

**`deletePart`** `{ designCode, code }`: a part missing from the model is deleted in one transaction, without a stamp (`clearedObjectName: null`). A part still in the model is first cleared there through the stamp, or its object would return as "to adopt" and the code with it. The delete removes the `plan_object` row; `part` and `part_geometry` go with it by cascade. Anything else that points at the part is a foreign key without a cascade, so the database refuses (`part-referenced`, 409; follower parts that name it in `same_as_part_id` are listed). A table added later that points at a part therefore blocks the delete without a change here. The code counter is never lowered, so the code is never handed out again.

**`resolveDuplicateId`** `{ designCode, crafterId, keepObjectName }`: only while the last import of the file as it is now stopped on duplicated IDs (`import-not-stopped`, 409); the ID must be one of them and the object one that carries it (`not-duplicated`, 409). The ID is cleared from every other object carrying it, then the model imported again. Several IDs may be duplicated at once; each call settles one, and while others remain the import stops again: a new `derived/import-stop.json` is written for the stamped file and the answer lists `remainingDuplicates`. **The expected hash for the stamp** cannot come from a successful import, since there is none: it is the model hash the server recorded with the stop (`import-stop.json`), which the reconciliation read takes only while it equals the file's hash now. The bridge's stamp leaves another code's duplicate as it was, and still refuses to add an object to one.

**Stamp failures.** Every typed failure of the bridge's `stamp` arrives as `reason: 'stamp-failed'` with `stampReason` set to the bridge's own reason (`bridgeStampFailureReasons` in `@crafter/schema/api`), and `issues` naming the refused operations or objects where the bridge does: 422 when the model is at fault (`model-not-found`, `model-unreadable`, `model-changed`, `model-stale`, `operations-refused`, `recompute-failed`, `geometry-changed`, `invalid-parts`, `duplicate-ids`, `interface-data-conflict`), 502 otherwise (`freecad-not-found`, `timeout`, `no-result-file`, `invalid-result`, `version-mismatch`, `script-error`, `unexpected-exit`, `invalid-input`, `verification-failed`, `swap-failed`). The server assigns the bridge's reason to the API's type, so a reason the bridge adds does not compile until it is added there. A failure of the import after the stamp is the import's (`import-failed`), with a message that says what was stamped.

**One model-writing command at a time per design** (`ModelImports.exclusive` in `src/model-import.ts`). A command holds the design from its first read to its last write. Meanwhile another reconcile command, `importModel`, `attachModel` and `adoptParts` of the same design are **refused** with `design-busy` (409), never queued; a reconcile command arriving while an import runs is refused with `import-running`. Refused rather than queued because a waiting command would act on findings the running one is about to make stale; the client reads the reconciliation again and asks again. Two imports still share one run, as before. Other designs are not affected. The server's stop waits for a held command as for an import. One process only: two servers on one library are not guarded against (as before).

**Draft only.** Every command finds the design's draft revision itself and refuses with `revision-not-draft` (409) when the latest revision is released or superseded (guidelines 8, rule 4). The database triggers of `packages/schema` refuse again if that check is bypassed; `src/designs.test.ts` shows both. A design has at most one draft: `createDraftRevision` refuses a second (`draft-exists`) and the unique index `revision_one_draft_per_design` refuses again.

**The development routes** (P0.8) import a committed fixture into a temporary library of their own, never into the configured library: the first request copies `fixtures/hex-pendant/hex_pendant_test.FCStd` into it and runs `import` on the copy, once; every later request shares that result. Nothing under `fixtures/` is written.

## What exists

| Path | What it is |
| --- | --- |
| `src/main.ts` | The entry: configuration, library, bridge, backups, development routes, listen, stop |
| `src/app.ts` | `createApp(options)`: health, the development routes, not-found and error answers. No network; tests call `app.request()` |
| `src/design-routes.ts` | The design reads and commands |
| `src/designs.ts` | `createDesign`, `attachModel`, the reads, and the draft check every command uses |
| `src/model-import.ts` | `importModel`: the per-design queue and hold, staging, parameters, the stop file, D11's call |
| `src/parameter-values.ts` | A `parameter` row's value and unit |
| `src/reconcile.ts` | The reconciliation read and `adoptParts`: `geometry.json` and the plan mapped onto `@crafter/domain`; the "check my model" list; hint mapping shared with `confirmUnlinkedSolids` |
| `src/reconcile-commands.ts` | `confirmUnlinkedSolids`, `reassignPart`, `deletePart`, `resolveDuplicateId`: hold, read, stamp, import, record |
| `src/part-geometry.ts` | A part's stored geometry, and D11's `rollStoredGeometryForward` |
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

- `src/designs.test.ts`: a design created, a model attached, the replaced model kept under the stamp's naming and only the last five kept over seven attaches (other files untouched), the app torn down and rebuilt on the same folder with both still there; a second draft refused by the command layer and by the unique index; malformed codes, a duplicate code, a folder left by hand, non-FCStd uploads (a PNG, zips without a top-level `Document.xml`, an empty and a truncated file), a missing file field, an oversized upload, malformed JSON, each a typed 4xx; a released revision refused by the command layer and, with the check bypassed, by the trigger.
- `src/start-library.test.ts`: the library location rules, creating and reopening, refusing a non-empty folder, a tampered and a newer database, one message per refusal, `settings.json`, and the backups: one a day, 14 kept over 20 days, before-migration copies untouched, the timer, a failure reported and not thrown.
- `src/model-import.test.ts`, with a stand-in for the bridge: what an import keeps and reports, a model saved again in place (`changed-since-import`, then the parameter changes), the same model twice writing nothing, concurrent calls sharing one run while `attachModel` waits, unsupported parameters, no model, an unknown design, a released revision refused before FreeCAD starts and by the trigger with the check bypassed, and each of the twelve bridge failure reasons arriving as itself with its status; a missing `freecadcmd` from the real bridge.
- `src/freecad.test.ts`, with FreeCAD: the hex pendant imported twice (byte-identical `derived/`, no plan row changed, 36 parameters), a variant with `ring_af` at 800 mm saved over the model (new hash, rows replaced, `ring_af` and the four cells computed from it reported), a wrong expected version, a 50 ms timeout, a zip FreeCAD cannot read, and two IDs each on two objects.
- `src/reconcile.test.ts`, with a stand-in for the bridge: the read before an import and after `derived/` is deleted, with the file changed since, and writing nothing; `adoptParts` mapping hints (and reporting those that do not map), storing geometry and raising the counter, after which every adopted part is unchanged; refusing codes not to adopt, an empty or malformed list, a model changed since import, a released revision (and the trigger with the check bypassed); a later import compared with what was adopted (moved by 50 mm, reshaped, missing).
- `src/freecad.test.ts`, V1.3 with FreeCAD: the hex pendant against an empty plan gives 28 to adopt and nothing else (five identical-part groups proposed); after `adoptParts`, 28 unchanged and the next code `P-029`; after `ring_af` is set to 800 mm, 23 parts shape changed (the six ring segments 45 × 60 × 473.427 mm before, 531.162 mm after, centres 50.15 mm out), the three grippers moved 50 mm, the canopy and the driver unchanged; the pinwheel lamp gives 6 unlinked solids with the four planks sharing a shape; a duplicated ID gives only the stop and `adoptParts` is refused; a missing part recorded with a plank's geometry is offered all four planks; an empty `CrafterId` is listed to adopt with `hasValidCode: false` and cannot be adopted.
- `src/reconcile-commands.test.ts`, V1.7 with FreeCAD, on temporary libraries holding copies of the fixtures; variant models made by the bridge's test job or by the `stamp` job itself on temporary copies: the pinwheel lamp from six unlinked solids to `P-001` to `P-006` in a confirmed order (and another order giving another assignment), all six unchanged after and the replaced model in `backup/` byte for byte; a subset; a hex pendant whose canopy lost its ID, confirmed as `P-029` past the 27 codes not yet adopted; the hex pendant adopted, `P-028` deleted while in the model (the object unlinked, the next confirmation `P-029`), a leader of an identical group refused (`part-referenced`) with the model untouched, a missing part deleted without a stamp; two missing pinwheel parts reassigned crosswise to solids not suggested for them, the records kept; two duplicated IDs settled one call at a time; D11 (a change shown for one import, kept by an import of the same bytes, gone after the next change; a stamp neither shows nor hides a change; a part missing across two imports keeps its geometry); every refusal (no model, not imported, malformed input, unknown object or part, a part not missing, the model edited between import and command, the model edited after the checks reaching the client as the stamp's own `model-changed`, a released revision by the command layer and by the triggers, a library that must not be written); the hold (another command, an import, an attach and an adoption refused while a command runs; a command refused while an import runs); each failure point of `confirmUnlinkedSolids` (the stamp killed at its timeout; the import after it killed at its timeout; the database refusing the write through a temporary trigger) leaving the documented state and settled by importing and adopting; the "check my model" list of the `repeats` and `conventions` fixtures as their expected-result files give it. It ends by checking that no file under `fixtures/` changed, no job log went to the system temporary folder and every temporary folder is gone.
- `src/model-check.test.ts`: the API's closed sets of unsupported-object reasons, finding codes (with each finding's fields) and stamp failure reasons equal the bridge's.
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
