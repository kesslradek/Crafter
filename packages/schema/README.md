# @crafter/schema

The database of one Crafter library: Drizzle tables, migrations, seed data, the triggers that freeze a released revision, and the ULID and part-code functions. Last true on 24 December 2026, after roadmap tasks V1.1, V1.2, V1.3, the commands of V1.7, the server side of V1.9 and V1.10 (migration 0004), and the import time (migrations 0005 and 0006).

Specification: `docs/guidelines.md` sections 5.3 (conventions), 6 (data model) and 8 rule 4 (released revisions are read-only). Handover open point 1 applies: until one real lamp has been planned by hand, this schema is an informed guess, so it holds only what V0 needs.

## May import

No other workspace. It is the bottom of the dependency order. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

The root entry (`@crafter/schema`) loads `better-sqlite3` and `node:fs`, so only server-side code may import it at run time. The browser imports `@crafter/schema/closed-sets` and `@crafter/schema/api` (Zod and constants only), or uses `import type`.

`@crafter/schema/api` (`src/api.ts`, added by roadmap P0.8) holds the HTTP API's request and response shapes: the failure shape and its closed set of reasons (`apiFailureReasons`), `GET /api/health`, the development routes' part list, and from V1.1 the designs: `createDesignRequestSchema`, `designListSchema`, `designDetailSchema` (with the model state, `modelStates`), `attachModelFields` and `attachModelResponseSchema`; from V1.2 the import: `importModelRequestSchema`, `importModelResponseSchema` with `parameterChangeSchema`, the parameters in `designDetailSchema`, and on the failure shape `bridgeReason` (the closed set `bridgeImportFailureReasons`, a copy of the bridge's), `duplicates` and `parameterName`; from V1.3 `reconciliationSchema` (the output of `reconcile` in `@crafter/domain`, which takes its types from here), `reconciliationResponseSchema`, `adoptPartsRequestSchema` and `adoptPartsResponseSchema`. From V1.7: the request and response schemas of `confirmUnlinkedSolids`, `reassignPart`, `deletePart` and `resolveDuplicateId`; `stampReason` on the failure shape with its closed set `bridgeStampFailureReasons` (a copy of the bridge's, as for the import); the reasons `design-busy`, `stamping-disabled`, `stamp-failed`, `not-unlinked`, `part-not-found`, `not-missing`, `part-referenced`, `import-not-stopped`, `not-duplicated`; and `modelCheck` on the reconciliation response, with `unsupportedObjectSchema`, `conventionFindingSchema` and their closed sets `unsupportedObjectReasons`, `conventionFindingCodes`, `findingSeverities`. These copy the bridge's `geometry.json` shapes because this package imports no other workspace; the bridge owns their meaning, and the server has a compile-time and a run-time check that the two do not drift (`apps/server/README.md`). From V1.9 and V1.10 (the part's record, materials, the cut list): `partCompletenessReasons`, `grainSchema`, `finishedDimensionsSchema`, `roughSizeSchema`, `roughSizeStateSchema`, `lengthSourceSchema`, `resolvedPartSchema`, `codesLabelSchema`, `cutListRowSchema`, `notOnCutListSchema`, `cutListSchema` (the output of `@crafter/domain`'s rules, which take their types from here), `designPartsResponseSchema`, `partRecordResponseSchema`, `materialSchema`, `materialListSchema`, `cutListResponseSchema`, `cutListPrintResponseSchema`, `authorResponseSchema`, the request schemas of `setPartMaterial`, `setPartKind`, `setGrainDirection`, `setRoughSize`, `setLengthSource`, `confirmIdenticalGroup`, `splitFromIdenticalGroup`, `createMaterial`, `updateDesignDetails`, `setAuthor` and the responses of the group and material commands; `targetMoistureContentPct` on `designDetailSchema`; `roughSizeConflicts` on the failure shape; and sixteen reasons (`material-not-found` to `settings-invalid`). For the part's layer (FR-31, FR-37): `setPartLayerRequestSchema`, `layerCodes` on `confirmUnlinkedSolidsRequestSchema` (a layer per object name, keys among `objectNames`), and the reason `layer-not-found`. For the reconcile and cut-list screens: `lastImportSchema` (the import time, FreeCAD version, model file name, helper and parameter counts, objects not up to date) and `nextPartCodes` on the reconciliation response, `importedAt` on the cut-list responses and on `revisionSummarySchema` (so on the design's draft), FreeCAD's `typeId` on an unlinked solid, the finished size on an unchanged and a moved part, and `lastFinishedSize` on a missing part. The server builds its answers with these schemas and the client parses them with the same ones, so the contract has one home. The URL convention is in `apps/server/README.md`.

## What it exports

| Export | What it is |
| --- | --- |
| `createLibrary(folderPath)` | Makes the folder layout (`crafter.db`, `backups/`, `designs/`), runs every migration, seeds the materials. Refuses a folder that holds a library or anything else. Synchronous. |
| `openLibrary(folderPath, { now? })` | Opens a library. If migrations are pending, first copies `crafter.db` into `backups/` with SQLite's backup function, then migrates. Async because the backup is. |
| `Library` | `{ folderPath, db, sqlite, close }`. `db` is Drizzle; `sqlite` is the raw `better-sqlite3` connection, for pragmas and backups. |
| Tables | `layer`, `trade`, `material`, `design`, `revision`, `codeCounter`, `planObject`, `part`, `partGeometry`, `parameter` |
| Closed sets | `revisionStatuses`, `partKinds`, `planObjectTypes`, `codePrefixByObjectType`, `codePrefixes`, `planTables`, each with a type and, where useful, a Zod schema; `planObjectCodePattern`, `designCodePattern`, `lookupCodePattern` |
| `and`, `asc`, `desc`, `eq`, `inArray`, `sql` | Drizzle's query operators, re-exported so the server has no `drizzle-orm` dependency of its own |
| `allocateCode(db, designId, objectType)` | The next code for a design (`P-001`, `P-002`, …), never reused. Call it inside the transaction that creates the object. |
| `recordExistingCode(db, designId, code)` | Raises the high-water mark to a code found in a model, so it is never handed out again |
| `peekCodes(db, designId, objectType, count, floorNumber?)` | The next codes `allocateCode` would hand out, recording nothing, optionally after a number in use outside the counter. For a command that must name codes before the transaction that takes them (V1.7: the stamp writes them into the model first) |
| `formatCode`, `parseCode`, `compareCodes` | Code text. Sort codes with `compareCodes`, never as text. |
| `ulid()`, `createUlidGenerator`, `isUlid`, `ulidTimeMs` | ULIDs, strictly increasing within one process |
| `databaseRefusalOf(error)` | Turns a trigger's refusal into `{ reason, table }`, or `null` for any other error |
| `fixedLayers`, `materialSeeds`, `seedLibrary` | Seed data and the idempotent seeding function |

Every connection opened by this package has `journal_mode = WAL` and `foreign_keys = ON`. Expected failures (`library_exists`, `not_a_library`, `migration_edited`, …) are typed results; exceptions mean a bug.

## Creating a library

```ts
import { createLibrary, openLibrary } from '@crafter/schema';

const created = createLibrary('/path/to/crafter-library');
if (!created.ok) console.log(created.reason); // 'library_exists' | 'folder_not_empty' | 'wal_unavailable'

const opened = await openLibrary('/path/to/crafter-library');
if (opened.ok) {
  // opened.backupPath is set when migrations ran
  opened.library.close();
}
```

`openLibrary` refuses, without touching the file, a database that has run a migration this code does not have (`database_newer_than_app`), one whose recorded migration hash differs from the file on disk (`migration_edited`), and one with an older migration that never ran (`migration_out_of_order`, which Drizzle 0.45 would otherwise skip for good). Migrations run with foreign keys off, as SQLite requires for a table rebuild, and `foreign_key_check` runs after; a violation is reported as `foreign_key_violation_after_migration` with the backup path. Drizzle commits before that check, so the remedy is to restore the backup.

## Data decisions worth knowing

- **Part codes** are `P-` and at least three digits. Past 999 they widen with no leading zero (`P-1000`), so text order breaks there: sort with `compareCodes`. In SQL, within one prefix, `ORDER BY length(code), code` gives the same order. The high-water mark per design and prefix lives in `code_counter`, because a `max()` over existing rows would hand out a deleted part's number again (guidelines section 6.3).
- **Design codes** are two to four capital letters, a hyphen and three digits, 001 to 999 (`HX-001`): `designCodePattern`, and the same rule as a `CHECK` (`designCodeCheck`; a test runs both on the same samples). **`design.folder_path`** is the design's folder relative to the library, `designs/<code>` or `designs/<code>-<slug>`, checked by `designFolderCheck`, unique. It is set once when the design is created and never follows a change of name (migration 0002, roadmap V1.1).
- **`revision.model_sha256`** is the hash of the model the revision holds: `attachModel` sets it and clears `freecad_version`; `importModel` (V1.2) confirms it and sets `freecad_version`. So `freecad_version IS NULL` with a hash means "attached, not yet imported".
- **`parameter` is a cache of the `Params` sheet** and carries the model hash it was read from. A foreign key ties `(revision_id, model_sha256)` to the revision's current hash, so a new import cannot change the hash while old rows remain: delete the parameters, set the new hash, insert the new ones, in one transaction (roadmap G9). Exactly one of `value_mm`, `value_deg`, `value_number` is set, so the unit is in the column name.
- **`part_geometry`** (migration 0003, roadmap V1.2) is what a part looked like when it was last reconciled: the input the next import is compared against (guidelines 7.4), kept because `geometry.json` is overwritten by every import. It is a fact a person accepted, not a cache, so it is stored. One row per part, `id` = the part's id (foreign key to `part`, deleted with it). Columns: `object_name`, `label` (FreeCAD's, for a person; never identity), `shape_fingerprint`, `placement_fingerprint`, `volume_mm3`, `area_mm2`, `centre_x_mm`, `centre_y_mm`, `centre_z_mm`, `finished_size_min_mm`, `finished_size_mid_mm`, `finished_size_max_mm` (sorted ascending; none is called the length), `finished_size_axes` (JSON, the three unit vectors in model axes: a small value with no links, guidelines 5.3), `recorded_at`. Measures are null for a part that was not one valid solid; each group (volume and area; the centre; the sizes with their axes) is all set or all null, by `CHECK`. It is a plan table with the three draft-only triggers, found through `plan_object` like `part`, and its id cannot change.
- **Follower parts** (guidelines section 6.4) set `same_as_part_id` and leave their own record empty: `kind`, `material_id`, the rough sizes, the grain direction and the length source null, `is_standing_alone` 0. A `CHECK` enforces both directions.
- **Migration 0004** (roadmap V1.9 and V1.10; D12, D14, D17, D21, D22) rebuilds `part`, `material` and `design` (SQLite cannot add a table `CHECK` in place) and recreates `part`'s five triggers; the generated copies were corrected by hand to fill the new columns (below), and a test migrates a library at 0003 and reads everything back (`src/part-record-schema.test.ts`).
  - `part.grain_direction_x`, `_y`, `_z`: the grain direction the owner chose, a unit vector in model axes, all three or none, length 1 within 10⁻⁶ (`part_grain_direction_check`). Null: not chosen (the domain then trusts the longest side by D17, or asks). It is never an index into the three sizes, because the bridge sorts them and their order can change at the next import; the domain matches it against the current directions by parallelism within 1° at every read and says "to choose again" when none matches (`packages/domain/README.md`). The stored value is kept until the owner chooses again.
  - `part.length_parameter_name` and `part.typed_length_mm` (D14): where the length comes from when the box is not the size. At most one, a non-empty name, a typed length above zero (`part_length_source_check`). The name is not a foreign key: `parameter` is rebuilt by every import, and a name that leaves the model makes the part incomplete rather than blocking the import.
  - `part.is_standing_alone` (D22), checked 0 or 1, default 0: split out of an identical group, so not proposed again.
  - The rough sizes are now all three or none (`part_rough_size_check`).
  - `design.target_moisture_content_pct` (D5, D21): per cent, 3 to 30, null until the owner sets it; no default.
  - `material.is_wood` and `material.added_at` (D12): every seeded row is a wood (`is_wood` 1, set by `seedLibrary`, `added_at` null); a material the owner adds has `is_wood` 0 and `added_at` set. `is_common` is now null for a non-wood and set for a wood; an added material is never a wood in V1 (`material_wood_check`). The seed module is unchanged, so the drift test against `wood-types.json` is unchanged; the test that a new library holds exactly the seeds expects the two new columns.
- **`revision.imported_at`** (migrations 0005 and 0006, roadmap V1.7 and V1.10): when the model the revision holds was last imported, UTC ISO 8601, set by the server in the transaction that records an import (`importModel`, and the import a reconcile command runs after its stamp). Importing the same bytes again records nothing, so it stays the time those bytes were first read; `attachModel` clears it with `freecad_version`. Two `CHECK`s: the timestamp form, and no import time without a FreeCAD version. Null for an import recorded before 0005. Migration 0005 adds the column with `ALTER TABLE … ADD COLUMN`, not drizzle-kit's rebuild: renaming a rebuilt `revision` fails, because the draft-only triggers of the plan tables name it (`error in trigger plan_object_draft_only_insert: no such table: main.revision`), so the two `CHECK`s of `src/tables.ts` are written on the column there. Migration 0006 recreates `revision_frozen_update` with `imported_at` among the columns a released revision may not change. `src/revision-import-time.test.ts` checks both `CHECK`s, the trigger, and a library at 0004 carried forward.
- **`plan_object.trade_id` is nullable.** FR-31 requires one trade per part, joint and step, but an imported part has none yet. The release gate must check it.
- **Materials** come from `packages/ui/design-system/assets/Wood/wood-types.json`, copied into `src/seed/materials.ts` because this package imports no other workspace. `src/seed/materials.test.ts` reads the JSON and fails if the copy drifts. The mapping: `density` to `density_kg_m3`, `hardness` to `hardness_kn`, `bending` to `steam_bending_rating`, `outdoors` to `outdoor_rating`, `durability` `"3–4"` to `durability_class_min` 3 and `durability_class_max` 4 (both null for "not classified"), `group` to `is_common`, `outnote` and `watch` to `outdoor_note` and `caution_note` (empty becomes null), `uses` to `typical_uses` as a JSON array.
- **Layers** are inserted by migration 0001, not by seeding, because the app cannot work without them. Their `code` is the design-system token suffix (`layer-<code>`). `src/seed/layers.ts` is a copy for code; a test asserts it equals the table.

## The released-revision pattern

Guidelines section 8 rule 4: a released revision is read-only; the command layer refuses, and the database refuses again. Every plan table (listed in `planTables` in `src/closed-sets.ts`) has three triggers in a hand-written migration:

```sql
CREATE TRIGGER <table>_draft_only_insert BEFORE INSERT ON <table>
WHEN (<status of NEW's revision>) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:<table>'); END;

CREATE TRIGGER <table>_draft_only_update BEFORE UPDATE ON <table>
WHEN (<status of OLD's revision>) <> 'draft' OR (<status of NEW's revision>) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:<table>'); END;

CREATE TRIGGER <table>_draft_only_delete BEFORE DELETE ON <table>
WHEN (<status of OLD's revision>) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:<table>'); END;
```

`<status of X's revision>` is:

- for a table with `revision_id`: `SELECT status FROM revision WHERE id = X.revision_id`
- for a subtype of `plan_object` (its `id` is the `plan_object` row): `SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = X.id`
- for a link table such as `joint_part`: the same join, through the column that points at the owning object

Use `<>`, not `IS NOT`: a missing revision gives NULL, the trigger stays quiet, and the foreign key reports the real problem. The update trigger checks both sides so a row cannot be moved into or out of a frozen revision.

When you add a plan table: add it to `planTables`, write its three triggers in the same migration, and add its cases to `src/triggers.test.ts`. `src/conventions.test.ts` fails if a table with `revision_id`, or a subtype of `plan_object` at any depth (its `id` a foreign key to `plan_object` or to another such subtype, as `part_geometry` to `part`), is in neither `planTables` nor `unfrozenRevisionTables` (for records such as builds, which point at a released revision but are not frozen with it), and if any of the three triggers is missing.

The revision row is frozen too: `revision_frozen_update` allows only `released` to `superseded` once a revision leaves draft, and `revision_frozen_delete` refuses deleting it. **A column added to `revision` must be added to `revision_frozen_update`.** Three more triggers keep the supertype honest: a `part` row must sit on a `plan_object` of type `part`, and neither `plan_object.object_type` nor `part.id` may change.

## Adding a migration

1. Change `src/tables.ts`. Build closed sets and `CHECK`s from `src/closed-sets.ts` and `src/sql-checks.ts`, so each rule has one home.
2. From `packages/schema`: `pnpm db:generate --name <what_it_does>`. For triggers or rows drizzle-kit cannot express, `pnpm db:generate:custom --name <what_it_does>` makes an empty SQL file in the same journal; separate statements with `--> statement-breakpoint` and never leave a chunk that is only comments.
3. Read the generated SQL before committing. When a table is rebuilt to gain a `NOT NULL` column, drizzle-kit copies the new column from the old table by name, which in SQLite reads as a string literal: write the value it should take instead (migration 0002 copies `'designs/' || code` into `folder_path`). Until it is merged, a generated migration may be corrected; afterwards never.
4. `pnpm db:check`, then `pnpm test` from the root. The conventions test reads the live schema.
5. Never edit a migration once merged (guidelines section 10.4). `openLibrary` refuses a database whose recorded hash differs from the file. Prettier skips `migrations/`.
6. If the migration changes plan tables, bump `plan.json`'s `schemaVersion` and add an upgrade function (guidelines section 10.4). Nothing implements `plan.json` yet.

**A table rebuild drops its triggers.** SQLite cannot alter a `CHECK` or a foreign key in place, so drizzle-kit rebuilds the table (create new, copy, drop old, rename), and the old table's triggers go with it. A migration that rebuilds a plan table must recreate its triggers in a custom migration straight after; the conventions test catches the omission. Adding a value to a closed set, such as a new object type, is such a rebuild.

## Drizzle 1.0

The project stays on Drizzle 0.45.4 and drizzle-kit 0.31.11 (guidelines section 3, roadmap D4). Drizzle 1.0, at release candidate on 24 December 2026, changes the migration folder: `meta/_journal.json` is removed and each migration becomes its own folder holding `migration.sql` and `snapshot.json`. `drizzle-kit up` converts the folder; the official guide says the SQL is preserved, and that on the first `migrate` the history table gains `name` and `applied_at` columns and earlier migrations are matched and not run again. Upgrading is therefore one mechanical conversion by Drizzle's own tool, not an edit of a migration's SQL. Source: https://orm.drizzle.team/docs/upgrade-v1. When upgrading, `inspectMigrations` in `src/library.ts` must be rewritten for the new history table.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project schema`.
