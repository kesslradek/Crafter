# Crafter: technology and development guidelines

Version 1, 24 December 2026. Owner: Radek.

Amended 24 December 2026 after the first session on the owner's Mac: FreeCAD version, library versions and install policy (section 3), repository layout (section 9), erasable syntax (section 10.2), definition of done and subagents (sections 10.6, 10.7), status of S1 (section 13). `eslint-plugin-react-hooks` added to the stack (section 3). Data model brought in line with the first migration (sections 6.1, 6.2, 8 rule 4, 10.4). The `import` job as built, fingerprints, the unlinked-solid rule and S2 closed (sections 6.4, 7.2, 7.4, 12, 13). Natural pieces, the owner's FreeCAD experience and the scope of V1 (sections 7.1, 14). Browser tests on the installed Chrome, the API contract's home, and a first number for S5 (sections 3, 9, 13). V1 decisions: one solid per piece, `stamp` sets or clears, no permanent dismissal, suggested reassignment, code order (sections 7.1 to 7.4, 14). The stamp as built, interface data in a headless save, and S6 partly answered (sections 7.3, 12, 13). What counts as a part, PartDesign bodies, and unsupported objects (sections 7.1, 7.4, 12). Designs, stored part geometry, adopting, and the URL convention (sections 6.2, 7.4, 8). How a stamping command keeps the model and the plan from disagreeing silently, and when the plan takes note of a change (sections 5.2, 7.3, 7.4). The part's record as built: grain direction, length source, identical groups, the owner's materials, unlinked solids in the 3D file (sections 2, 6.2, 6.4, 7.2). The screens as built: selection in the address, import times, the write dialog, the slice test (sections 3, 6.2, 7.3, 10.5). Amended 25 December 2026: spikes S3 and S7 answered, and what that means for part drawings (sections 7.1, 13); visibility of parts and layers (section 3). A follower's layer (section 6.4). Spike S5 answered and the import's angular deflection set (section 13). Amended again the same day after spike S1 (`docs/spikes/S1-bridge-on-macos.md`): FreeCAD path resolution, settings isolation and the stdout rule (section 7.2), behaviour observed on macOS with FreeCAD 26.3.0 (section 12), S1 closed (section 13). A second number for S5, from the 79-part wave shelf (section 13).

This document fixes how Crafter is built: the stack, where each piece of data lives, who may change it, and the rules every change to the code must follow. It implements "Crafter: functional requirements" (FR-01 to FR-61) and uses the Crafter design system for everything visual.

Where this document says "decided", the choice is made. Where it says "spike", the choice depends on a test that has not been run yet; section 13 lists them.

## 1. Decisions at a glance

| Question | Decision |
| --- | --- |
| What kind of app | A local web app. One server process on your Mac, used in a browser. No cloud, no accounts. |
| Language | TypeScript everywhere, strict mode. Python only inside the FreeCAD bridge. |
| Who owns geometry | FreeCAD. The `.FCStd` file is the only source of shapes, positions and key dimensions. |
| Who owns everything else | Crafter, in one SQLite database per library. |
| How the two are linked | A permanent `CrafterId` property on each part in the FreeCAD file (FR-58). Nothing else is used as identity. |
| How Crafter reads the model | A bridge runs `freecadcmd` headless and writes meshes and measurements. The browser never parses the `.FCStd`. |
| 3D viewer | three.js, showing one mesh per part exported by the bridge. |
| Released plans | Frozen. A release writes an immutable snapshot (plan data, model copy, PDF packs) with a hash. |
| Phone in the workshop | Reads a released plan offline and captures notes, photos, issues and step ticks. It never edits the plan. |
| Docker | Not used. The bridge must run the same FreeCAD installation you model with. |

## 2. Architecture

```mermaid
flowchart LR
  FC[FreeCAD desktop<br/>you edit shapes] -->|saves| F[(model.FCStd)]
  B[Bridge<br/>freecadcmd + Python] -->|reads, stamps IDs,<br/>sets parameters| F
  B -->|meshes, sizes, clashes| D[(derived cache)]
  S[Crafter server<br/>Node + TypeScript] --> B
  S --> DB[(crafter.db<br/>SQLite)]
  S --> M[(media and<br/>revision snapshots)]
  W[Desktop browser<br/>edits the plan] -->|HTTP API| S
  P[Phone<br/>reads and captures] -->|HTTP API| S
```

Three rules hold the design together:

1. **One writer per store.** Only the server writes the database. Only the bridge writes the `.FCStd`, and only for two reasons: stamping IDs and changing parameters. Only you, in FreeCAD, change shapes.
2. **Every fact has one home.** A size that comes from the model is never typed into Crafter. A material chosen in Crafter is never stored in FreeCAD. One exception, decided 24 December 2026: the length of a part whose box is not its size, such as a flexible LED strip, comes from a named parameter of the model when one gives it, and is otherwise typed into the part's record and shown as typed on screen and on paper.
3. **Derived data is disposable.** Meshes, cut-list sizes, clash results and thumbnails can be deleted and rebuilt from the model and the database.

## 3. Technology stack

| Area | Decided | Why | Rejected |
| --- | --- | --- | --- |
| Runtime | Node.js, current Active LTS line (26 at the time of writing), pinned in `.nvmrc` | One language for server and client; long support window | Deno, Bun: no gain for this app |
| Language | TypeScript, `strict` and `noUncheckedIndexedAccess` on | Types catch broken links between records at compile time | Plain JavaScript |
| Workspace | pnpm workspaces, one repository | Shared schema and domain code without publishing packages | Separate repos |
| Server | Hono on Node, with Zod validation on every route | Small, typed end to end, no code generation | Express (untyped), NestJS (too heavy for one user) |
| Database | SQLite through `better-sqlite3`, schema and migrations with Drizzle | See section 5 | JSON files as the store; PostgreSQL |
| Client | React with Vite | You already build with it; best three.js integration | Server-rendered frameworks: nothing here needs them |
| Server state | TanStack Query | Caching and invalidation after each command | Hand-written fetch state |
| UI state | Zustand, for selection, layer visibility and camera only | Viewer, cut list and step list must share one selection (FR-55). While a page is open the store is the selection; between pages and across a reload it travels in the address as `?part=`. Which parts and layers are hidden is kept in the same store, per design, for the life of the page only: it is never stored or sent to the server, and a reload shows everything. A saved view (FR-38) will be the durable form | Redux |
| 3D | three.js via `@react-three/fiber` and `drei`; `three-mesh-bvh` for picking | Click-to-select, dimming, section planes and exploded view are all standard three.js | Parsing `.FCStd` in the browser as the main path |
| Styling | CSS custom properties generated from the design system's `tokens.json`; components in `packages/ui` | The design system is the single source of look | Tailwind or any other CSS framework |
| PDF | Print routes rendered to PDF by a Chromium-family browser driven by Playwright | One layout engine for screen and paper; title block on every sheet (FR-01) | PDF libraries that need a second layout |
| Images | `sharp` for thumbnails | Fast, no external service | Storing only originals |
| Tests | Vitest for unit and integration; Playwright for end-to-end, driving the installed Google Chrome (channel `chrome`). No browser is downloaded | One runner for TypeScript; real browser for the viewer; the owner's earlier projects already test on Chrome | Jest; Playwright's own Chromium download, about 590 MB for each Playwright version |
| Lint and format | ESLint with `typescript-eslint` and `eslint-plugin-react-hooks`, Prettier | Widest tool support; the hooks rules catch stale values and misordered hooks, and fail the build | None |
| Bridge | Python scripts run by `freecadcmd`, FreeCAD's own interpreter | FreeCAD is the only tool that reads its files with full fidelity | Re-implementing FreeCAD's document model in JavaScript |

Versions: use the latest stable release of each library when the repository is created, then let the lockfile pin them. Upgrade deliberately, one library at a time, with the test suite green before and after.

Points decided on 24 December 2026:

- **TypeScript 6.0.x, not 7.** `typescript-eslint` 8.77.0, its latest release, supports TypeScript below 6.1, and section 10.2 depends on its type-aware rules. Move to TypeScript 7 when `typescript-eslint` supports it.
- **Drizzle on the stable 0.45 line, not the 1.0 release candidate.** Checked before the first migration was merged: 1.0 does change the migration folder layout, and Drizzle's own `drizzle-kit up` converts a folder with the SQL preserved (https://orm.drizzle.team/docs/upgrade-v1). That one mechanical conversion is the single exception to "a merged migration is never edited" (section 10.4). The upgrade also needs the migration checks in `packages/schema` rewritten, because they read the 0.45 history table.
- **"Latest stable" means latest that is at least one day old.** pnpm holds back a release published in the last 24 hours, as a guard against a compromised package. The hold-back is left on; no exception is added for a library that happens to have released today.
- **No dependency runs an install script.** pnpm blocks them unless allowed in `pnpm-workspace.yaml`. Nothing is allowed today: `better-sqlite3` and `sharp` ship prebuilt binaries, and `esbuild` is denied by name.
- **Browser tests run on the installed Google Chrome.** Chrome updates itself, so a rendering difference can appear between two test runs without any change here. That is accepted for tests. For PDF packs it is open: a released pack is a frozen file, but two releases months apart would be laid out by different Chrome versions. Decide when PDF rendering is built (Phase 2) whether packs need a pinned browser.
- **The server runs its TypeScript directly on Node**, with no build step and no loader. Workspace packages are consumed as source the same way. This is why section 10.2 limits the code to syntax Node can strip.

**FreeCAD version.** The supported version is 26.3, the one installed on the owner's Mac, because the bridge must run the installation you model with (section 1). The planning-phase tests ran on 1.1.3 on Linux, and the fixtures were saved by it. Spike S1 repeated the headless evidence on 26.3.0 and it holds; what behaves differently is in section 12. Record the version in settings; the bridge refuses to run against a different `major.minor` until the fixture tests pass on it.

**Why not read `.FCStd` in the browser.** It works: `occt-import-js` read the earlier test file directly. But a real model holds helper shapes, hidden objects and boolean inputs (the hex pendant has 28 parts and 55 helper shapes). Deciding what counts as a part would mean re-implementing FreeCAD's rules. FreeCAD has to be installed anyway for FR-59, so it does the reading. Keep `occt-import-js` in mind only as a fallback viewer for a machine without FreeCAD.

**Why not a desktop shell (Electron, Tauri).** The workshop phone needs to reach the same app, which a local server already allows. A shell can be added later without changing anything in this document.

## 4. Data ownership

| Data | Owner | Stored in | Crafter may |
| --- | --- | --- | --- |
| Part shapes, positions, joints cut into the model, new parts | FreeCAD | `.FCStd` | Read |
| Key dimensions (the Parameters sheet) | FreeCAD | `.FCStd` | Read, and change through the bridge (FR-59) |
| Detailed part drawings (TechDraw pages) | FreeCAD | `.FCStd` | Read and export |
| Permanent part ID | Crafter assigns, FreeCAD carries | `CrafterId` property in `.FCStd`, `code` in the database | Stamp once, never change |
| Materials, finishes, joint records, tolerances | Crafter | Database | Edit |
| Steps, checks, handovers, builds, issues | Crafter | Database | Edit |
| Layers, saved views, placeholders, notes | Crafter | Database | Edit |
| Photos, sketches, voice notes, compliance documents | Crafter | Files under `media/`, indexed in the database | Add, never overwrite |
| Meshes, finished sizes, volumes, clashes, thumbnails | Nobody (derived) | `derived/` cache | Delete and rebuild |
| Released plan | Nobody (frozen) | `revisions/<n>/` | Read only |

The hex pendant test file also carries `CrafterLayer`, `CrafterMaterial`, `CrafterKind` and `CrafterNote`. Treat these as **import hints**: read once when a part first appears, to prefill the record, and ignored afterwards. Only `CrafterId` is authoritative.

## 5. Storage

### 5.1 Decision: SQLite is the system of record

The requirements say the plan is "a set of linked records, not a folder of files". That sentence decides it.

| Criterion | One SQLite database | JSON file per design | Weight |
| --- | --- | --- | --- |
| Links enforced (a note cannot point at a deleted part) | By the database | By code you must write and trust | High |
| Release-gate checks (unused parts, joints with no step) | Queries or loaded records | Loaded records | Medium |
| Library across designs: components, materials, builds (FR-26, FR-48) | Natural | Needs a second index | High |
| Crash safety | Transactions | Atomic file rename | Medium |
| Readable without the app, diffable in git | No | Yes | Medium |
| Frozen revisions, offline phone copy | Needs an export | Natural | High |

SQLite wins on the high-weight rows except the last, and the last is solved by exporting a snapshot at release (section 8). So: **the database is the truth for work in progress; the snapshot is the truth for a released revision.**

### 5.2 Folder layout

One library folder holds everything. Back it up as a whole.

```
crafter-library/
  crafter.db                      SQLite, WAL mode
  settings.json                   FreeCAD path and version, units, LAN mode
  backups/                        nightly database copies, 14 kept
  designs/
    HX-001-hex-pendant/
      model/model.FCStd           working geometry; you edit this in FreeCAD
      model/backup/               last 5 copies replaced by the bridge or by attaching a model
      derived/                    rebuildable: parts.glb, geometry.json, thumbs/
      media/                      photos, sketches, voice notes, documents
      revisions/
        R01/
          plan.json               frozen plan data
          model.FCStd             frozen geometry
          parts.glb               frozen meshes
          packs/                  full PDF and one PDF per trade
          manifest.json           hashes of everything above
      builds/B-0001/              photos and measurements of one built lamp
```

Rules:

- Paths in the database are relative to the library folder, so the library can be moved.
- Every stored file has its SHA-256 recorded. A mismatch is reported, never silently accepted.
- Media files are never renamed or overwritten. A replaced photo is a new file.
- `derived/` is in `.gitignore` and may be deleted at any time.

### 5.3 Database conventions

- Tables: singular, `snake_case` (`part`, `joint_part`). Columns: `snake_case`.
- Units are part of the column name: `length_mm`, `mass_g`, `power_w`, `temp_c`, `angle_deg`. No unit strings in values. Millimetres throughout.
- Booleans start with `is_` or `has_`. Timestamps end in `_at` and hold UTC ISO 8601 text. Dates end in `_on`.
- Primary key: `id`, a ULID as text. Human-readable identity: `code` (`P-001`), unique within a revision.
- **Lookup table for any list that can grow** (material, joint type, finish product, trade, tool). **`CHECK` constraint for closed sets** (`status`, note `kind`).
- `PRAGMA foreign_keys = ON` always. Every link is a real foreign key.
- A JSON column is allowed only for a small value with no links in it: a camera pose, the layer states of a saved view. If another record could ever point at it, it is a table.
- No soft deletes. Removal is a real delete inside a draft revision; history lives in released snapshots.
- In TypeScript the same fields are `camelCase`; Drizzle does the mapping.

## 6. Data model

### 6.1 The plan object

FR-37 puts every object on exactly one layer. FR-31 gives it exactly one responsible trade. FR-49 lets a note point at almost anything. One supertype table makes all three enforceable:

```
plan_object
  id, revision_id, code, object_type, layer_id, trade_id, origin_id
```

Every part, joint, dimension, step, placeholder, note and symbol has one row here and one row with the same `id` in its own table. `plan_object.object_type` holds part, joint, dimension, step, check, item, placeholder and note: the types with a code prefix in section 6.3. Symbol and saved view get a type when their prefix and table are decided; that migration rebuilds `plan_object` and must recreate its triggers. `trade_id` may be empty in a draft, because an imported part has no trade yet; the release gate refuses a part, joint or step without one (FR-31). Notes, issues, placeholders and step links point at `plan_object.id`, so they are ordinary foreign keys. `origin_id` points at the same object in the previous revision, which is what makes "what changed" (FR-28) and "carry notes forward" (FR-53) simple.

### 6.2 Tables

**Library** (shared by all designs)

| Table | Holds |
| --- | --- |
| `material` | Woods and other materials. Seeded from the design system's `wood-types.json`: density, hardness, bending, durability. Units in names: `density_kg_m3`, `hardness_kn`; durability as `durability_class_min` and `durability_class_max`. `is_wood` marks the seeded woods; a material the owner adds has a name, a density if known and `added_at`, and is never a wood |
| `finish_product` | Product, coats, grit, cure time |
| `component` | Bought items with size, clearances, heat, wiring notes, supplier and part number (FR-48) |
| `supplier` | Name and contact |
| `layer` | The six fixed layers: base, wood, electrical, stone and metal, finish, safety |
| `trade` | Who does the work and the qualification it needs |
| `joint_type`, `tool` | Extensible lists |

**Design and revision**

| Table | Holds |
| --- | --- |
| `design` | Code (`HX-001`: two to four capitals, a hyphen, three digits), name, intended use, room conditions (FR-02), and its folder relative to the library, named once at creation and never renamed. Target moisture content, `target_moisture_content_pct`, with no default |
| `revision` | Number, status (`draft`, `released`, `superseded`), model hash, FreeCAD version, release date, snapshot hash. The model hash is set by attaching a model and confirmed by importing it; the FreeCAD version is empty until the model is imported. The time of its last import, `imported_at` |
| `parameter` | Mirror of the FreeCAD Parameters sheet: name, value in `value_mm`, `value_deg` or `value_number`, comment, and the model hash it was read from, tied to the revision's current hash by a foreign key. Read-only cache, rebuilt on every import. |
| `code_counter` | The highest number ever handed out per design and code prefix, so a code is never reused (section 6.3) |
| `gate_result` | One row per release-gate check: status, who, when |

**Plan content** (each also has a `plan_object` row)

| Table | Holds | Requirement |
| --- | --- | --- |
| `part` | Kind (made, bought, natural), material, rough size, `same_as_part_id`. The grain direction the owner chose, stored as a unit vector in the model's axes and matched to the import's current directions within 1°; when none matches it is "to choose again". Where the length comes from when the box is not the size: a parameter name or a typed length. `is_standing_alone` for a part split out of a group. Grain and rough size apply only to a made part whose material is a wood. Finish waits for `finish_product` | FR-04, FR-05, FR-10 |
| `part_geometry` | What the part looked like when the plan last took note of it: object name and label in the model, both fingerprints, finished size with its directions, volume, area, centre. It is what the next import is compared against. One row per part | FR-61 |
| `joint` | Type, fit, glue or fastener, `is_contact_only`; parts through `joint_part` | FR-11 |
| `dimension` | Nominal, tolerance plus and minus, cut to size or cut to fit, the object it is fitted to, `is_critical` | FR-06, FR-13 |
| `item` | Anything bought: timber stock, hardware, glue, finish, electrical; quantity, unit, supplier, part number; substitutes through `item_substitute` | FR-14, FR-15 |
| `step` | Number, kind (step, glue-up, handover, test), instructions, qualification; links through `step_object` | FR-21 to FR-23, FR-32, FR-35 |
| `check` | Pass condition, method, the dimension or object it tests | FR-25 |
| `placeholder` | Kind, status (`open`, `reserved`, `resolved`), needed-by step, largest size, access side, cable entry, heat, keep-clear, builder's-choice limits, resolving component or part | FR-44 to FR-47 |
| `note` | Kind (instruction, warning, question, decision, remark), target object, optional spot on a view, question status, who to ask; trades through `note_trade` | FR-49 to FR-53 |
| `saved_view` | Layer states and camera, as JSON | FR-38 |

**Build records** (outside revisions; they point at a released one)

| Table | Holds | Requirement |
| --- | --- | --- |
| `build` | Serial, revision used, dates, hours | FR-26 |
| `build_step_log` | Step done, by whom, when | FR-32 |
| `check_result` | Measured value, pass or fail, date | FR-25 |
| `issue` | Raised against an object, from the workshop; status | FR-27 |
| `media` | Path, hash, kind, taken at, linked object | FR-26, FR-52 |
| `document` | Compliance file items by type | FR-20 |

### 6.3 Identity

- A part's `code` is `P-` and three digits, assigned by Crafter in order, **never reused and never renumbered**, including after the part is deleted.
- The same code is stamped into the FreeCAD object as `CrafterId`. The FreeCAD object `Name` and `Label` are free to change.
- Other objects follow the same pattern: `J-` joint, `D-` dimension, `S-` step, `PH-` placeholder, `N-` note, `C-` check, `I-` item.
- Codes stay the same across revisions. Database `id`s do not.

### 6.4 Identical parts

Each physical piece in the model is one `part` with its own code. Where several are the same (five of the six ring segments in the test fixture), the followers set `same_as_part_id` to the first one and leave their own specification empty. The cut list groups by that link to give a quantity; FR-57 uses it to highlight matching parts. The bridge proposes groups by equal `shapeFingerprint` (volume, area, face and edge counts and finished size, rounded); you confirm. A mirror image has the same fingerprint, so a left and a right hand part are proposed as one group and must be told apart by eye. A part split out of a group stands alone and is not proposed again. When the leading part of a group is split out or deleted, the next member by code leads and takes over its record. A follower is on its leader's layer: a group is one specification and one cut-list row, so one trade's layer, and changing the leader's layer moves the group.

## 7. The FreeCAD bridge

### 7.1 Model conventions

A `.FCStd` file works with Crafter when:

- It holds one fixture. Units are millimetres, Z is up, the fixture's underside or mounting face is at Z = 0 unless noted.
- A **part** is an object that carries its own `CrafterId` property. Anything without one is a helper or an unlinked solid (section 7.4), whether visible or not. In PartDesign the ID is on the Body, not on a feature inside it.
- Each part is exactly one valid solid.
- Key dimensions live in a spreadsheet whose name or label is `Params`, each with an alias and a comment in column C. Geometry reads them through expressions.
- Detailed drawings were to be TechDraw pages drawn by hand in the same file. Spike S7 showed that a part sheet can be generated from the geometry for most joinery, and S3 that hand-drawn pages can be collected only as DXF. Which of the two the product uses is not yet decided; nothing is built either way (section 13).
- Each physical piece is one solid with its own `CrafterId`. A part is not a link, an array element or a mirror of another object; the import reports such an object by name and says what Crafter needs instead. Decided for V1 on 24 December 2026, to be looked at again after the first real design.
- A natural piece, such as a hollow log, is one envelope solid with a `CrafterId`: the largest shape the piece may have. Its minimum and maximum sizes, required flat or bored areas and photos are kept in Crafter (FR-10). Decided 24 December 2026; not yet tried on a real design.

These conventions are also how the owner learns to model: the owner is new to FreeCAD, so there are no earlier habits to fit. `docs/modelling-guide.md` teaches them on a starter model in `fixtures/starter/`, and recommends PartDesign with one Body per piece. The import job checks them and lists what a model breaks, by object. It is proven on Part-workbench solids, on PartDesign bodies, and on links, arrays, clones, mirrors, compounds and patterns, which it reports by name as unsupported (`packages/bridge/README.md` has the lists of what is supported, what is reported and what is not detected).

`hex_pendant_test.FCStd` follows all of these and is the reference example.

### 7.2 Contract

The bridge is a set of Python scripts in `packages/bridge/freecad/`, each run as a separate `freecadcmd` process.

- Input: the path of a job file, passed in the environment variable `CRAFTER_JOB`. The job file is JSON.
- Output: a result JSON file whose path the job names. **Never parse stdout**: what FreeCAD prints there is not a contract. 1.1.3 printed recompute progress; 26.3 prints a banner, OCCT messages and warnings, unordered with the script's own output (section 12).
- One job at a time, through a queue in the server. Each job has a timeout.
- Scripts use only FreeCAD's bundled Python and its standard library.
- **Which `freecadcmd`.** The wrapper takes the first that is set: the environment variable `CRAFTER_FREECADCMD`; then `freecad.commandPath` in the library's `settings.json`; then the default macOS path `/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd`. Tests and anything else that runs without a library use the first or the last. The installed version must match `freecad.expectedMajorMinor` (`"26.3"`) or the job is refused. `settings.example.json` at the repository root shows the shape.
- **FreeCAD settings are always isolated.** Every job runs with `FREECAD_USER_HOME` set to a new, empty folder inside the job's temporary folder, deleted afterwards. The owner's FreeCAD settings are never read or written: `freecadcmd` rewrites `user.cfg` on every exit and archives crash reports, and results must not depend on interface preferences. The price is that a preference which legitimately changes output is ignored, so a job script sets anything that matters (tessellation tolerance, export options) explicitly. Decided after spike S1.

| Job | Does | Writes the `.FCStd` |
| --- | --- | --- |
| `import` | Lists parts, unlinked solids and helpers. Writes `geometry.json`: volume, area, face and edge counts, centre of mass, axis-aligned box, finished size along the part with its three directions, a shape fingerprint and a placement fingerprint, import hints, and the parameter list; millimetres, Z up. Writes `parts.glb`: one node and one mesh per part, node name = `CrafterId`, then one per unlinked solid, named `unlinked:<object name>`; every node says in its `extras` whether it is a part or unlinked; metres, Y up, as glTF requires. No mass: Crafter computes it from volume and material. Reads the shapes as saved and does not recompute | No |
| `stamp` | Sets `CrafterId` on named objects, with codes the server allocated. Also clears it from a named object, which is how a copy made in FreeCAD loses the ID it should not have | Yes |
| `set-parameters` | Changes values in `Params`, recomputes, validates | Yes |
| `clash` | Finds overlapping part pairs and placeholder keep-clear intrusions (FR-41) | No |
| `export` | STEP of the model, DXF of flat parts, SVG or PDF of TechDraw pages (FR-30) | No |

**Finished size is measured along the part, not along the axes.** In the test fixture a ring segment's axis-aligned box is 271 × 410 × 45 mm, but the blank is 473 × 60 × 45 mm. `import` reports the three sizes of the smallest box in the part's own orientation, sorted, each with its direction (FR-05). It does not say which is the length: for wood that runs with the grain, which is decided in Crafter. Spike S2 showed this is exact for the fixture; a flexible or bent part such as an LED strip gets a correct box that is no use as a cut size.

### 7.3 Writing safely

Every job that writes follows the same steps:

1. Check the file's hash equals the hash from the last import. If not, stop: the model changed in FreeCAD and must be re-imported first.
2. Copy the file to a temporary path and work on the copy.
3. Recompute and validate: no object in an error state, every part one valid solid, no new overlaps.
4. If valid, check the model's modification time and hash once more, keep the old file in `model/backup/` (the last five are kept) and rename the stamped copy over the model from a temporary file in the same folder. If not, discard the copy and report why. The old model stays (FR-59).
5. Run `import` again.

A command that stamps writes the database only in the transaction that records that second import, and only when the import read exactly the file the stamp produced. Codes are named before the stamp and taken in that transaction, so a refused stamp uses none up. If anything fails after the stamp, the model is newer than the plan's last import, and the next import shows the difference honestly (to adopt, missing, found again); one command then restores the intended state with the same codes. Duplicated IDs are settled one code at a time. One model-writing command runs at a time per design; others are refused, not queued, because a waiting command would act on findings about to go stale.

New codes are handed out in the order of the list on the reconcile screen, which you can reorder before confirming; after the stamp a code is permanent.

Crafter cannot tell whether the file is open in FreeCAD. The screen that changes parameters says so and asks you to reload the file in FreeCAD afterwards. Before any command that writes the model file, the reconcile screen says what will be written, that a backup is kept and that the file should be closed in FreeCAD first; afterwards it says to reopen the file there.

### 7.4 Reconciling after an import (FR-61)

| Found | Crafter does |
| --- | --- |
| A part with a known `CrafterId`, same shape and placement fingerprints | Nothing |
| A known `CrafterId`, a different shape or placement fingerprint | Marks the part "geometry changed", reopens checks and gate results that depend on it, flags linked objects on other layers (FR-42) The plan takes note of the new geometry at the next import of a changed model, so a change shows for exactly one import: changed since you last imported. A stamp never counts as that import |
| A solid with no `CrafterId` that looks like a part: a shape object whose shape is exactly one valid solid, that nothing else is built from (references, hidden back-links and repeats do not count), and that is not itself a link, array, clone, mirror, compound or binder. Those, and objects holding several solids or an invalid one, are reported by name as unsupported. Visibility is not used. The rule and its known misses are in `packages/bridge/README.md` | Lists it as unlinked. You confirm; Crafter assigns a code and runs `stamp`. It cannot be dismissed for good: it shows again at every import until it gets an ID or leaves the model, because remembering it would mean identifying an object that has no ID. |
| A known code missing from the model | Marks the part "geometry missing". Its record, notes and links are kept until you reassign or delete them. Never deleted automatically. When an unlinked solid has the same shape fingerprint, Crafter suggests it as the part's new geometry; you confirm. |
| The same `CrafterId` on two objects (a copy made in FreeCAD) | Stops the import and asks which one keeps the code. Crafter then clears the ID from the other through `stamp`, and that object shows as unlinked |
| A `CrafterId` the plan does not know (a model that already carries IDs) | Lists it to adopt. Adopting creates the part with that code, fills in the import hints where they map, stores its geometry and raises the code counter past it |
| A `CrafterId` that is not a part code, such as an empty one | Lists it, marked as not adoptable, with what is wrong |

**Shape changed or moved.** A different shape fingerprint is "shape changed", whatever the placement says, and is shown with its sizes before and after and the shift of its centre. The same shape with a different placement is "moved", with distance and direction from the stored centre. A suggestion made by shape fingerprint is never applied without your confirmation.

## 8. Access rules

1. **The client talks only to the API.** No component reads a file or the database.
2. **Reads and commands are separate.** A read returns data shaped for one screen. A command is a named action on the plan (`resolvePlaceholder`, `releaseRevision`, `answerQuestion`), validated with Zod, run in one transaction. There is no generic "update row" endpoint. Reads are `GET /api/...`; commands are `POST /api/commands/<commandName>`. A design is named by its code, never by its database id. Every failure carries a reason from a closed set, and the reason fixes the HTTP status.
3. **Rules live in `packages/domain`** as pure functions over plain data: the release gate, the cut list, seasonal movement (FR-12), stock calculation (FR-16). They do not import the database, the server or React.
4. **A released revision is read-only.** The command layer refuses, and a database trigger refuses again. Every plan table carries the triggers described in `packages/schema/README.md`. The revision row is frozen too: after release the only change allowed is `released` to `superseded`.
5. **Derived values are computed, not stored.** Quantities, the cut list, "open placeholders", gate status of system checks. Store only what a person decided or measured. A cache is allowed when it records the hash of its inputs.
6. **Nothing else writes the database.** Scripts and Claude Code use the API or a migration, never direct SQL against a working library.

### 8.1 Revisions and release

- A design has at most one `draft` revision. Starting a new revision copies every plan object from the last released one, keeping codes and setting `origin_id`.
- `releaseRevision` runs the gate. The eight system checks are computed on the spot; the five manual checks must each have a `gate_result` signed after the last change to the model or plan. The electrical check must name the qualified person.
- On success, in this order: export `plan.json`, copy the model and meshes, render the PDF packs, write `manifest.json` with hashes, set the revision to `released`, set the previous one to `superseded`. If any step fails, nothing is marked released.
- `plan.json` contains every record of the revision with codes as keys. It is the only input the PDF renderer and the phone need.

### 8.2 What each output is built from

| Output | Built from |
| --- | --- |
| 3D viewer, part preview (FR-54 to FR-56) | `parts.glb` plus `part`, `layer`, `saved_view` |
| Cut list (FR-05) | `part` plus finished sizes from `geometry.json` |
| Order list (FR-14) | `item`, `component`, `supplier` |
| Build steps (FR-21) | `step`, `step_object`, `media` |
| Check sheet (FR-25) | `check`, `dimension` |
| Trade pack (FR-33) | `plan.json` filtered to one trade's layer, plus base and safety layers and its handovers |
| Open-items list (FR-46, FR-51) | `placeholder` and `note` by status |
| Revision diff (FR-28) | Two `plan.json` files compared by code |
| Compliance file (FR-20) | `document`, `check_result`, drawings |

### 8.3 The phone

The phone captures; the desktop edits.

- It can open any released revision and keep it for offline use: `plan.json`, meshes and images cached by a service worker (FR-29).
- It can add notes, photos, sketches, voice notes, issues, step ticks and check results (FR-27, FR-52). Offline, these wait in a local outbox and are sent when the phone next reaches the server.
- Everything the phone sends is an addition with its own ID, so two devices can never overwrite each other.
- It cannot edit plan content or touch a draft.

Offline caching and the camera need HTTPS, which a plain LAN address does not have. See spike S4. Until that is solved, the PDF pack is the offline copy.

## 9. Repository layout

```
crafter/
  apps/
    server/            Hono API, command handlers, job queue, PDF rendering
    web/               React client: desktop editor and phone views
  packages/
    schema/            Drizzle tables, Zod types, migrations; the API's response shapes (`@crafter/schema/api`)
    domain/            Pure rules: gate, cut list, movement, diff
    bridge/            Node wrapper and freecad/ Python scripts
    ui/                Design-system components and generated tokens.css
  fixtures/
    hex-pendant/       hex_pendant_test.FCStd and its .parts.json
    pinwheel-lamp/     pinwheel_lamp_test.FCStd, no part IDs
  docs/
    README.md          index of every document
    guidelines.md      this file
    requirements.md    copy of the master kept in Claude
    handover.md        planning-phase snapshot and standing instructions
    environment.md     tools, versions and paths on the development machine
    spikes/            one written result per spike in section 13
  roadmap/             one plan per version: V0.md, V1.md
  spikes/              code of a spike kept for reference
  CLAUDE.md            points here; lists the commands in section 10.6
```

Dependencies point one way: `web` and `server` use `domain`, `schema` and `ui`; `domain` uses only `schema` types; nothing imports from an app.

## 10. Development guidelines

### 10.1 Order of preference

When there are several ways to add something, take the first that works:

1. Read it from the model.
2. Compute it from records that already exist.
3. Add a column or table and a command.
4. Add a bridge job.
5. Add a dependency.

### 10.2 Code

- No `any`. No non-null `!` outside tests. Exhaustive `switch` on every union.
- Only TypeScript syntax that can be erased: no `enum`, no `namespace`, no constructor parameter properties. Relative imports name the file with its `.ts` or `.tsx` extension. The compiler enforces both.
- Functions return typed results for expected failures (`{ ok: false, reason }`); exceptions are for bugs.
- Every API input and every bridge result is parsed with Zod before use.
- No lengths without a unit in a name: `lengthMm`, not `length`.
- Dates and times are created on the server.
- Components take data and callbacks; they do not fetch. Hooks in `apps/web/src/api` do.

### 10.3 Interface

- Colours, type, spacing and radius come only from design-system tokens. No literal hex values or pixel sizes in components.
- Use the components in `packages/ui`. A new control is added to the design system first.
- A status is always an icon and a word; colour only confirms it. Copper marks selection and nothing else.
- Parts in the viewer use the `part` tokens. Grain swatches are for material pickers, never for texturing the model. A swatch is a picture of a wood and holds the wood's own colours; it is generated from the snapshot and pinned to it by a test, and is the one place where a colour that is not a token appears in the code.
- Every interactive element is reachable by keyboard and shows the focus ring. Touch targets on phone views are at least `control-touch`.
- Messages say what happened and what to do next, in plain words.

### 10.4 Database changes

- Every change is a Drizzle migration, committed with the code that needs it. A merged migration is never edited; the server refuses to open a library whose recorded migration differs from the file. The one exception is the mechanical folder conversion when Drizzle moves to 1.0 (section 3).
- A migration that changes plan tables also bumps `plan.json`'s `schemaVersion` and adds an upgrade function, so old snapshots stay readable.
- Before migrating a real library the server copies `crafter.db` into `backups/`.

### 10.5 Tests

| Level | Covers | Must pass before |
| --- | --- | --- |
| Unit (Vitest) | Every function in `domain`: each gate check has a passing and a failing case | Every commit |
| Bridge integration | Each job against `fixtures/hex-pendant`: 28 parts found, IDs match `.parts.json`, sizes within 0.1 mm, parameter change to 800 mm and back leaves the file valid | Any change in `bridge` or to the FreeCAD version |
| API integration | Each command against a temporary library, including refusal on a released revision | Every commit |
| End to end (Playwright) | Select a part in the viewer, cut list and a step and see it highlighted in all three; release a revision; open it on a phone-sized screen. Today: the whole usable slice from an empty library to a printed cut list, through the screens only (`e2e/slice.spec.ts`), which runs first so that it starts empty | Every merge |

A bug fix starts with a test that fails.

### 10.6 Definition of done

A change is done when:

- `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
- The requirement it serves is named in the commit or pull request (for example `FR-55`).
- New data has one owner in section 4 and follows section 5.3.
- No fact is stored twice.
- Interface changes were checked at desktop width and at phone width.
- This document is updated if a decision in it changed.
- Every other document the change makes untrue is corrected in the same change (`docs/handover.md` section 10.2).

### 10.7 Working with Claude Code

- `CLAUDE.md` tells the agent to read this file first and to run the three commands in 10.6 before finishing.
- The agent works on a branch and never against the real library; it uses `fixtures/` and a temporary library.
- The agent does not edit merged migrations, released snapshots or anything under `revisions/`.
- For FreeCAD work, the agent writes or changes a bridge script and proves it against the fixture. It does not hand-edit `.FCStd` contents.
- Subagents run on Opus 5.5 at most, at high effort at most, and never on Fable (`docs/handover.md` section 10.1).

### 10.8 Git

- `main` always passes the tests. Work on short branches.
- Commit messages: `type(scope): what changed`, with the FR number where one applies.
- The code repository holds no real designs. The library folder is separate and has its own backup.

## 11. Security and backup

- The server listens on `127.0.0.1` by default. LAN mode is a setting; when on, a device must be paired once with a code shown on the desktop.
- No telemetry, no external requests at run time. Fonts and scripts are bundled.
- Uploaded files are stored under generated names; original names are kept as data only.
- Backup is the library folder. The server also copies `crafter.db` nightly into `backups/` using SQLite's backup function, and before every migration.
- Restoring means replacing the library folder and starting the server. `derived/` rebuilds itself.

## 12. FreeCAD behaviour to remember

Observed while building the test fixtures with FreeCAD 1.1.3:

- A document created headless has every object hidden when opened in the desktop app. Visibility and colours must be set in a session with the interface running. Crafter therefore ignores visibility and trusts `CrafterId`.
- Hiding a group hides its members. Scripts must only change visibility on shape objects.
- Mesh export is empty unless each shape is tessellated first.
- The GLB export names each node after the object's `Label`, not after a custom property. FreeCAD also renames a duplicate label without saying so. The `import` job therefore does not use FreeCAD's exporter: it writes `parts.glb` itself from FreeCAD's tessellation, with node name = `CrafterId`, and never relabels anything.
- `freecadcmd` prints progress to stdout during every recompute.
- Custom properties added to ordinary Part objects survive save and reopen with no Python class attached. This is what makes `CrafterId` safe.
- Expressions that read the `Params` sheet survive save and reopen, and a parameter change recomputes the whole model headless. The hex pendant was resized between 520 and 1,200 mm with every part still valid and no overlaps.
- After the desktop app is killed, the next start shows a recovery dialog. This does not affect `freecadcmd`.

Observed on macOS with FreeCAD 26.3.0, headless only (spike S1, 24 December 2026; evidence in `docs/spikes/S1-bridge-on-macos.md`):

- Confirmed on 26.3: custom properties survive save and reopen; expressions survive and a parameter change recomputes headless; mesh export is empty unless each shape is tessellated first; GLB node names are object labels. Not reproduced on 26.3: recompute progress on stdout (only a four-line banner, through a pipe or a terminal). The interface items above were not tested.
- **The exit code does not report failure.** An uncaught exception, a syntax error and a missing script all exit 0, with one line on stderr. `sys.exit(n)` and `os._exit(n)` do give `n`. Only the result file says whether a job worked.
- **A `.py` script is imported by its file name, not run as `__main__`.** Its folder goes at the end of `sys.path`, so a script named like a bundled module never runs and still exits 0: `build.py` loses to the bundled PyPA `build` package. A `.FCMacro` file is run as `__main__` and is not affected.
- **`PYTHON*` environment variables are ignored** (`sys.flags.ignore_environment = 1`). `PYTHONDONTWRITEBYTECODE` does not stop `__pycache__/`; `sys.dont_write_bytecode = True` inside the script does, for what it imports, and a `.FCMacro` leaves none.
- Every positional argument is processed as a file after the script, by extension; an unknown option prints the usage and exits 1 without running the script. With no script argument `freecadcmd` waits on stdin as a console.
- `freecadcmd` never stayed alive after a script ended. SIGTERM to the process group ends it at once; a killed run leaves `$FREECAD_USER_HOME/temp/FreeCAD_Doc_*` behind.
- `App.Version()` is a list of eight strings, `['26', '3', '0', '20261203 (Git shallow)', …]`; `major.minor` is `v[0]` and `v[1]`. `freecadcmd --version` prints it in 0.03 s.
- Triangles from a face's `tessellate()` already face outwards. `Shape.copy()` drops a stored triangulation. `Edge.Degenerated` is a property, not a method, and a sphere's pole edges have no curve.
- **A headless save writes no interface data.** `GuiDocument.xml`, the colour files it refers to and the thumbnail are left out: 251 of the hex pendant's 356 entries. A model saved that way opens without its colours, camera and thumbnail. The `stamp` job therefore carries those entries over from the original file, byte for byte and without interpreting them. That FreeCAD's interface reads the result correctly has not been checked; until the owner has checked it, no real model is stamped (`packages/bridge/README.md`, Interface data).
- `saveAs()` renames the document after the new file; `saveCopy()` does not. Opening a document sets its label to the file name.
- A PartDesign feature links back to its body through the hidden `_Body` property, so a rule that asks "does another object use this one" sees every body as used.
- `App::Link` answers `hasattr` with its target's properties, so a link to a part looks as if it had the part's `CrafterId`. The import reads an object's own property list instead.
- Draft arrays and clones can be built and read headless. PartDesign lets one Body hold several separate solids (`AllowCompound` is on by default), although FreeCAD's documentation says a Body is one solid.
- With `FREECAD_USER_HOME` set, FreeCAD keeps `user.cfg`, `system.cfg`, `temp/` and `CrashReports/` flat in that folder and rewrites `user.cfg` on every normal exit. `~/Library/Application Support/FreeCAD/Mod` stays on `sys.path` even then.
- Opening, recomputing and closing without saving leaves the `.FCStd` byte-identical and creates nothing beside it. `save()` in place creates `<name>.<YYYYMMDD-HHMMSS>.FCBak` beside it; `saveAs()` to a new path does not.
- The GLB exporter writes metres and Y up, one root node named after the document, part placements as node transforms, and one glTF primitive per B-rep face (331 for the hex pendant's 28 parts). No materials headless.
- Labels are made unique silently: setting a label already in use gives the next free number (`P-002` becomes `P-003`).
- Hex pendant: open 0.13 s, full recompute 0.17 s, whole process 0.37 s.

## 13. Spikes and open risks

Each spike is a small test to run before building on the assumption. This table keeps the status; the evidence for a spike that has been run is in `docs/spikes/`.

| ID | Question | Status | If it fails |
| --- | --- | --- | --- |
| S1 | Does the bridge behave the same with FreeCAD on macOS as in the Linux tests, and where is `freecadcmd` in the app bundle? | **Closed** for the headless bridge, 24 December 2026: works on FreeCAD 26.3.0 with the precautions in sections 7.2 and 12. `freecadcmd` is at `/Applications/FreeCAD.app/Contents/Resources/bin/`. Not run: `gui.py` and anything with the interface, which needs the owner present. Evidence: `docs/spikes/S1-bridge-on-macos.md` | Fix paths in settings; run the fixture tests on the Mac before anything else |
| S2 | Can `import` report finished T × W × L along each part's own axes reliably? | **Closed**, 24 December 2026: yes. Candidate frames from the normals of planar faces, measured with the exact box; all six ring segments give 45 × 60 × 473.427 mm, equal to the model's `seg_len` within 0.001 mm, and stable under rotation. Principal axes alone were 4 to 5 mm out, because the finger joints tilt them. Not covered: parts with no planar face other than a sphere; flexible or bent parts. Evidence: `docs/spikes/S2-finished-size.md` | Not needed. What remains for Crafter is the grain axis: one of the three reported directions, stored on `part`, the longest by default |
| S3 | Can TechDraw pages and DXF be exported headless? | **Answered**, 25 December 2026, headless on FreeCAD 26.3: a TechDraw page, a view and a dimension can be created and recomputed, and the page exports as DXF with its dimensions. SVG and PDF export need FreeCAD's interface module, which does not load in `freecadcmd`. Evidence: section 3.8 of `docs/spikes/S7-part-sheet-from-geometry.md` | Generated part sheets (S7). A hand-drawn TechDraw page only where a part is not a stack of flat layers, collected as DXF or exported by hand |
| S4 | Can an iPhone use the app over HTTPS on the home network with a locally trusted certificate, so offline caching works? | Not tested | Use the PDF pack offline; phone capture only while connected |
| S5 | Is viewer performance acceptable for the largest realistic model? | **Answered**, 25 December 2026, on generated chandeliers of 254 parts (the largest realistic fitting, every fastener a part), 614 and 2,006, through the real server and web app on an Apple M3. Up to 614 parts turning stays within 16.7 ms a frame (5.5 to 8 ms at 254), selecting a part takes 51 to 68 ms in a built app, and every server read is under 12 ms. What was felt was waiting, and it scaled with triangles, not parts: the import gave every circle about 126 segments, so the 254-part model was 1.2 million triangles, its import took 11.5 s and the model view froze for 1.2 s while it found the edge lines. Acted on the same day: the import now uses an angular deflection of 0.5 rad, FreeCAD's own on-screen default, which in the spike cut that model to 0.21 million triangles and the freeze to 0.23 s. Not acted on, because not needed below about 600 parts: edge lines off the opening path; memoised list rows and meshes. Evidence: `docs/spikes/S5-large-model.md` | Merging meshes per layer when nothing is selected pays only at about 2,000 parts |
| S6 | Does stamping an ID or changing a parameter while the file is open in FreeCAD ever lose work? | **Partly answered**, 24 December 2026. Headless: the stamp refuses when the model's hash, modification time or size moved since the import or just before the swap (tested). If FreeCAD has the file open and the owner saves afterwards, the stamp is overwritten; Crafter cannot prevent that, only detect it at the next import. The half that needs FreeCAD's interface has not been run; the procedure is in `docs/spikes/S6-stamp-while-open.md` | Require the file to be closed; detect by modified time before and after |
| S7 | Can a part sheet that a carpenter could cut a joint from be generated from the model's geometry alone (FR-07)? | **Answered**, 25 December 2026: yes, for a part that is a stack of flat layers along the normal of its face side, with straight or angled sides and holes square to that face. Sheets for two ring segments of the hex pendant and two beams of the square beam pendant were drawn with no human input, and each part was rebuilt from the numbers printed on its sheet alone: every face located, the beams exact, the finger-jointed segments within 0.05 mm, which is the rounding to one decimal. Reference faces are chosen by rule from what survives of the blank; a part with no surviving end, such as a mitred one, is dimensioned from the blank's square end. Not covered: curved and twisted parts, which need templates (FR-09); features along a second axis, such as a dowel hole into an edge; a layout that adapts to any part; tolerances and fit, which the model does not hold. Evidence: `docs/spikes/S7-part-sheet-from-geometry.md` | Hand-drawn TechDraw pages, collected as DXF (S3) |

Already shown to work: permanent IDs in the file, headless parameter changes with validation, STEP export, and reading a `.FCStd` in the browser.

## 14. Build order

This follows the delivery order in the requirements.

| Phase | Build | Requirements |
| --- | --- | --- |
| 0 | Repository, schema, fixture tests, spikes S1 and S2 | FR-58 |
| 1 | Bridge `import` and `stamp`, reconcile screen, viewer with selection and part panel. Decided 24 December 2026: V1 extends this to a usable slice, which also edits a part's record and prints a cut list, and is then used on one real design before anything more is built (`roadmap/V1.md`) | FR-54 to FR-56, FR-60, FR-61, and from Phase 2: FR-04, FR-05 |
| 2 | Parts, joints, items, steps, builds, issues; revisions, release with system checks, full PDF | FR-01, FR-02, FR-04 to FR-08, FR-11, FR-14, FR-21, FR-26 to FR-29 |
| 3 | Layers and trades, trade packs, placeholders, notes | FR-31, FR-33, FR-37 to FR-39, FR-44, FR-49 to FR-51 |
| 4 | Safety and calculation: movement, tolerances, electrical and heat records, check sheets, clashes, handovers | FR-10, FR-12, FR-13, FR-17 to FR-20, FR-24, FR-25, FR-32, FR-35, FR-41, FR-43, FR-45 to FR-47, FR-53 |
| 5 | Time savers: parameters from Crafter, stock layout, component library, phone offline and capture, exports | FR-03, FR-09, FR-15, FR-16, FR-22, FR-23, FR-30, FR-34, FR-42, FR-48, FR-52, FR-57, FR-59 |

Section and exploded views (FR-54) are not part of V1; they come with build steps, which give an exploded view its directions. A draft cut list is printed with the installed Chrome (section 3).

The first step in the requirements, proving the content by hand with one real lamp, comes before Phase 0 and is not replaced by anything here.
