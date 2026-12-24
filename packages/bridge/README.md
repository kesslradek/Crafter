# @crafter/bridge

The Node wrapper around FreeCAD's headless `freecadcmd`, and the Python job scripts it runs (guidelines section 7). Last true on 24 December 2026, roadmap tasks P0.4, P0.5 and P0.6.

Built and tested against FreeCAD 26.3.0 on macOS (spike S1, `docs/spikes/S1-bridge-on-macos.md`). Jobs today: `import`. Not built yet: `stamp`, `set-parameters`, `clash`, `export`.

## May import

`@crafter/schema`. Nothing from an app. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9). It imports neither today.

## What it exports

| Export | What it is |
| --- | --- |
| `createBridge(options)` | A bridge with its own queue: `{ runner, importModel(input) }` |
| `importModel(runner, input)` | Runs `import` on one model; returns `ImportOutcome` with the parsed `geometry.json` |
| `createJobRunner(options)` | The queue on its own: `run({ script, input, valueSchema, timeoutMs })` |
| `resolveFreecadcmdPath(settingsCommandPath?, env?)` | Which `freecadcmd` to use (below) |
| `interpretRun(evidence)` | The pure decision table from process end and result file to outcome |
| `readGlbJson(bytes)` | Reads a GLB's header, JSON chunk and BIN chunk, no dependency |
| `geometrySchema`, `Geometry`, `Part`, … | Zod schema and types of `geometry.json` |
| `resultFileSchema`, `JobFile` | The job file and result file contract |
| `BridgeFailure`, `ImportFailure` | The closed sets of failure reasons |

`BridgeOptions`: `freecadcmdPath` (required), `expectedMajorMinor` (default `"26.3"`), `defaultTimeoutMs` (default 120 000), `killGraceMs` (default 5 000), `logDir` (optional).

Every expected failure is a typed result, `{ ok: false, reason, message, … }`; the promise never rejects for one. `message` is written for a person: what happened and what to do next. Exceptions are bugs.

| `reason` | When |
| --- | --- |
| `freecad-not-found` | The `freecadcmd` path does not exist or is not executable |
| `timeout` | The job ran past its timeout and was killed |
| `no-result-file` | The process ended without writing a result file, whatever its exit code |
| `invalid-result` | The result file, the job's value or `geometry.json` does not parse; a bridge bug |
| `version-mismatch` | FreeCAD's `major.minor` differs from `expectedMajorMinor` |
| `script-error` | A job script raised an exception; a bridge bug |
| `unexpected-exit` | The result says ok but the exit code is not 0 |
| `job-failed` | A job's own typed failure (`runner.run` only; `importModel` maps it, below) |
| `model-not-found`, `model-unreadable` | `import`: no file at the path, or FreeCAD cannot open it |
| `duplicate-ids` | `import`: the same `CrafterId` on several objects; `duplicates` names them (guidelines 7.4) |
| `model-changed` | `import`: the file's bytes changed while it was read |

Every outcome carries `diagnostics`: `pid` (also the process group id), `exitCode`, `signal`, `wallMs`, `logPath`. None of it decides the outcome.

## Which `freecadcmd`

The first that is set: the environment variable `CRAFTER_FREECADCMD`; the library's `settings.json` value `freecad.commandPath` (the caller passes it in); the default `/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd`. `settings.example.json` at the repository root shows the settings shape.

## The job contract

```
packages/bridge/freecad/
  crafter_bridge.FCMacro    the entry: every job starts here
  crafter_common.py         JobFailure, hashing, rounding
  crafter_model.py          parts, helpers, unlinked solids, measures, fingerprints, Params
  crafter_size.py           finished size along the part (spike S2)
  crafter_glb.py            the parts.glb writer
  crafter_import.py         the import job
  testing/                  test-only jobs (echo, sleep, raise, no result, make a variant)
```

For each job the wrapper:

1. Makes a new temporary folder with `job.json`, an empty `freecad-home/`, and the log file.
2. Runs `freecadcmd <absolute path of crafter_bridge.FCMacro>` and nothing else on the command line, with `CRAFTER_JOB=<job.json>` and `FREECAD_USER_HOME=<freecad-home>`, stdin closed, stdout and stderr to the log, in its own process group. The environment is reduced to `HOME`, `PATH`, `TMPDIR`, `LANG`, `LC_*`, `USER`, `LOGNAME` plus those two.
3. At the timeout sends SIGTERM to the process group, and SIGKILL after the grace period; after a timeout it sends SIGKILL to the group once more when the leader has ended, so nothing survives.
4. Reads `result.json`, parses it with Zod, decides the outcome (`interpretRun`), and deletes the folder.

The job file: `{ jobSchemaVersion: 1, script, resultPath, expectedMajorMinor, input }`. `script` is relative to `packages/bridge/freecad/`; the entry refuses anything outside it.

The result file: `{ resultSchemaVersion: 1, freecad: { version, majorMinor }, outcome, … }` with `outcome` one of `ok` (`value`), `job-failed` (`code`, `message`, `details`), `version-mismatch` (`expected`), `script-error` (`errorType`, `message`, `traceback`). The entry writes it under a temporary name and renames it, so a killed job never leaves half a file.

**Why one `.FCMacro` entry.** `freecadcmd` imports a `.py` argument by its file name, so a script named like a bundled module never runs (`build.py` lost to the bundled `build` package). A `.FCMacro` runs as `__main__`. The entry sets `sys.dont_write_bytecode` before importing anything, so no `__pycache__/` appears (`PYTHONDONTWRITEBYTECODE` is ignored by FreeCAD's embedded Python). Helper modules carry a `crafter_` prefix so nothing on FreeCAD's `sys.path` shadows them.

**Why the exit code is not trusted.** `freecadcmd` exits 0 after an uncaught exception, a syntax error, or a missing script (S1). A run is a success only when the result file exists, parses, says `ok`, the exit code is 0, and the version matches. The entry itself exits 1 on any failure outcome.

**Version gate.** The entry compares `App.Version()` with the job's `expectedMajorMinor` before running the job script, and writes `version-mismatch` without running it, so a future write job cannot run on an untested FreeCAD. The wrapper checks the result header again.

**Settings isolation.** Every job gets a new, empty `FREECAD_USER_HOME`, deleted with the job folder. The owner's FreeCAD settings are never read or written. A job sets anything that affects output explicitly.

**Logs.** stdout and stderr go to `freecadcmd.log` in the job folder; code never reads them. With `logDir` set every log is copied there. Without it a failed job's log is kept beside the deleted job folder as `<tmp>/crafter-job-XXXXXX.log` and its path is in `diagnostics.logPath`; a successful job's log is deleted.

**One job at a time.** Each runner has an in-process queue. A failed or timed-out job does not block the next.

## The `import` job

Input: `modelPath` (opened, never saved; its SHA-256 is checked before and after), `outputDir` (created when missing), `tessellation.linearDeflectionMm` (from `ImportInput.linearDeflectionMm`, default 0.1). It writes `parts.glb` and `geometry.json` into `outputDir` under temporary names and renames them at the end, `parts.glb` first. It reads the shapes as saved, without a recompute: that is what the owner sees in FreeCAD. On a typed failure nothing is written.

### `geometry.json`, schema version 1

Millimetres, FreeCAD axes, Z up. Floats are rounded to 6 decimals (directions to 9) on output only. No timestamps and no paths: two runs on the same file give byte-identical output.

```
schemaVersion        1
model                { sha256, fileName, documentName, objectCount }
freecad              { version: App.Version(), majorMinor }
mesh                 { file: "parts.glb", linearDeflectionMm, nodeCount }
parts[]              sorted by CrafterId
  crafterId, objectName, label, typeId
  problems[]         empty, or any of no-shape, no-solid, several-solids, invalid-shape
  hints              { layer, material, kind, note }: CrafterLayer, CrafterMaterial, CrafterKind, CrafterNote, or null
  measures           null when the object has no solid, else:
    volumeMm3, areaMm2, solidCount, faceCount, edgeCount
    centreMm         centre of mass [x, y, z]
    axisAlignedBox   { minMm, maxMm, sizeMm }: OCCT's optimal box from the exact geometry
    finishedSize     { sizesMm, axes, method }: the blank, in the part's own orientation (below)
  shapeFingerprint, placementFingerprint
unlinkedSolids[]     sorted by object name: objectName, label, typeId, measures, shapeFingerprint
helperCount          shape objects without CrafterId that are not unlinked solids
staleObjectNames[]   objects not up to date when the file was opened (Touched, Invalid, Error)
parameters[]         every aliased cell of the sheet named Params, by row: alias, cell, value, unit, comment
```

No mass: the bridge does not know the material (roadmap G1). Mass is computed in `packages/domain` from `volumeMm3` and the material's density.

A part is any object with a `CrafterId`, never decided by name, label or visibility. A part that is not exactly one valid solid is reported with its `problems`, not dropped.

`parameters`: `value` is in `unit`. Units are FreeCAD's internal ones: `mm`, `mm^2`, `mm^3`, `deg`, `kg`, `s`; `null` for a plain number. A text cell, a cell in error, or any other quantity type has `value: null`. `comment` is column C of the same row, or null.

### Finished size (spike S2, FR-05, roadmap G6)

The smallest box that holds the part in its own orientation: the blank. A ring segment of the hex pendant is 271.4 × 410.0 × 45 mm along the model's axes and 45 × 60 × 473.427 mm along its own. `sizesMm` is sorted ascending; `axes[i]` is the direction of `sizesMm[i]` in the model's axes, sign fixed so the largest component is positive, the third the cross product of the first two. None of the three is called the length: which one runs with the grain is Crafter's fact (G6).

How (`crafter_size.py`): candidate frames from every ordered pair of planar-face normals, from each planar normal with the most perpendicular principal axis of inertia (cylinders), from the principal axes, and the global axes; each ranked by the box around the vertices and points along curved edges; those within 1 % of the best measured exactly with OCCT's optimal box on the rotated shape. `method` names the rule of the winning frame: `planar-faces`, `planar-face-and-principal-axis`, `principal-axes` or `global-axes`. Evidence, the full table and the cases where it is wrong (a flexible LED strip modelled as a closed band): `docs/spikes/S2-finished-size.md`.

### Unlinked solids (roadmap G3)

An object is listed as an unlinked solid when all of these hold:

- it has no `CrafterId`;
- it is a shape object (derived from `Part::Feature`: primitives, booleans, PartDesign bodies and features, sketches);
- its shape is exactly one valid solid;
- no other shape object consumes it: it is not the value of any link property (type `App::PropertyLink*` or `App::PropertyXLink*`) of another shape object. Expressions do not count, since every object reads `Params`; groups do not count, since a group is not a shape object.

Visibility is not used. Results: hex pendant 0 unlinked and 55 helpers (all 55 are wedges, blanks and cutters consumed by a boolean); pinwheel lamp 6 unlinked (`StoneBase`, `Plank1`–`Plank4`, `Globe`), 0 helpers. The rule was written from the generators before it was run and gave both numbers on the first run; nothing in it names an object.

Known failure cases, reasoned from how FreeCAD links objects; none is present in the fixtures, so none is tested:

- **Missed:** a real part used as an input to another object. A dowel that is also the tool that cuts its own hole, the source of a `Part::Mirroring`, `Draft` array or clone, a member of a `Part::Compound`. The consumer is then a candidate only if it is one solid itself.
- **Missed:** a part placed through `App::Link`, which is not a `Part::Feature`.
- **Missed:** every feature inside a PartDesign body; the body is listed instead, which is the intended result.
- **Listed wrongly:** a loose helper solid that nothing uses (a reference box, an old version kept aside).

The list is a proposal; the owner confirms each one before Crafter stamps it (guidelines 7.4).

### Fingerprints (roadmap G2)

Two values with two jobs. Both are `v1:` followed by the first 16 hex digits of the SHA-256 of a canonical text; the prefix changes if the definition does.

- **`shapeFingerprint`**: the same for congruent parts wherever they sit; changes when the shape changes. Built from volume rounded to 0.01 mm³, area to 0.01 mm², face count, edge count, and the three finished sizes sorted ascending, rounded to 0.001 mm. The sizes make it separate parts with equal volume, area and counts but different proportions; they are independent of position and orientation (S2: within 10⁻¹³ mm under random rotations). Ring segments 2 to 6 of the hex pendant share one; segment 1, with its cable hole, differs.
- **`placementFingerprint`**: changes when the part moves or turns. Built from the centre of mass and the axis-aligned box corners, each rounded to 0.001 mm. A turn that leaves both unchanged (a cylinder about its own axis, a symmetric part by 180°) leaves the part occupying the same space and is not reported.

Rounding steps are about a million times the numeric noise measured on 24 December 2026: the shapes stored by FreeCAD 1.1.3 and the same shapes recomputed by 26.3 differ by at most 1.2 × 10⁻⁹ in volume, area, centre and box. A value lying within that noise of a rounding boundary (a half step, 0.0005 mm) could flip after a recompute; designed dimensions do not sit there.

Known limits: a mirror image has the same `shapeFingerprint` as the original (left and right pieces group together; the owner confirms groups, guidelines 6.4). Two different shapes with equal rounded volume, area and counts would collide.

## `parts.glb`

One node per part that has a solid, named by its `CrafterId`, in `geometry.json` order (sorted by ID). Each node has one mesh with one primitive: `POSITION` (with min and max), `NORMAL`, and `indices` (16-bit, 32-bit above 65,535 vertices). No materials: the viewer colours parts from the design system's `part` tokens. A model with no parts gives a valid GLB with an empty scene and no BIN chunk. `asset.extras` repeats the convention and the deflection.

**Coordinate convention.** glTF 2.0 as the specification says: **metres, +Y up**, right-handed. A FreeCAD point (x, y, z) in millimetres is written as **(x / 1000, z / 1000, −y / 1000)**; normals map the same way without the scale. This is a rotation (no mirror), so triangle winding is kept. Vertices are in **world coordinates**; nodes have **no transform**. So a part's `axisAlignedBox` in `geometry.json`, min (x₀, y₀, z₀) and max (x₁, y₁, z₁) mm, is the mesh box min (x₀, z₀, −y₁) / 1000 and max (x₁, z₁, −y₀) / 1000 m. `geometry.json` stays in millimetres with Z up. To show a part in model axes, a viewer either reads positions as they are (Y up, metres) or puts every node under one group scaled by 1000 and turned +90° about X.

**Tessellation.** Linear deflection from the job, default 0.1 mm, never from a FreeCAD preference. Each part's shape is copied without any triangulation stored in the file, then tessellated; FreeCAD's per-face triangles are joined into one primitive. Angular deflection is whatever `Part.Shape.tessellate` uses internally; Python cannot set it, and with an empty `FREECAD_USER_HOME` no preference can change it. Normals are averaged over the triangles of each B-rep face only, so edges between faces stay sharp. The triangles face outwards: the test checks that every part's mesh volume equals its solid volume within 0.2 %.

**Why the bridge writes the GLB itself, not FreeCAD's `Import.export`.** Measured on the hex pendant, 0.1 mm, three runs each (`spikes/glb-writer-choice/`):

| | `Import.export` after relabelling | Own writer (`crafter_glb.py`) |
| --- | --- | --- |
| File size | 308,976 bytes (JSON chunk 143,540) | 183,572 bytes (JSON chunk 18,520) |
| glTF primitives | 331, one per B-rep face | 28, one per part |
| Nodes | 29: a root named after the document, 28 part nodes | 28 part nodes, no root |
| Triangles | 4,992 | 4,992 |
| Node names | Labels: correct only because every label was first neutralised, then set, then checked | `CrafterId`, no label touched |
| Time, whole step | 32 to 37 ms (relabel 0.4, tessellate 25, export 6 to 11) | 67 to 75 ms |
| Byte-identical on a second run | not checked | yes (tested) |

The relabelling route worked here (no label was renamed). The own writer was chosen anyway: node names do not depend on FreeCAD's undocumented label rules, which silently rename duplicates; three.js makes one `Mesh` per primitive, so the viewer gets 28 meshes instead of 331 and picking, highlighting and dimming work per part with no walking up the tree; the file is 41 % smaller; units, axes and transforms are fixed by this code, not by whatever a future FreeCAD exporter does. The cost: about 35 ms more per import, about 160 lines of Python to own, and normals that are averaged rather than exact. This departs from spike S1's recommendation 8 ("the fallback writer is not needed"), on the numbers above.

## Tests

```
pnpm test                               # everything, bridge and browser tests included
pnpm test:unit --project bridge         # this workspace only
CRAFTER_SKIP_FREECAD=1 pnpm test:unit   # skip every test that starts FreeCAD
```

All FreeCAD tests are in `src/freecad.test.ts`, one file, so only one `freecadcmd` runs at a time. Without `CRAFTER_SKIP_FREECAD=1` a missing FreeCAD fails them; with it they are skipped and the test named "FreeCAD integration tests were SKIPPED" prints a warning (a normal run names it "… ran"). Each test copies the fixture it needs into a new temporary folder; a variant model (a duplicated ID, a changed parameter) is made by `freecad/testing/crafter_test_variant.py` with `saveAs()` to a new path. The suite ends by checking that no `__pycache__` exists under `freecad/` and that both committed fixtures have their committed SHA-256. The whole bridge suite takes about 5 s.

Pure parts (the outcome table, path resolution, a missing `freecadcmd`) are tested without FreeCAD in `src/outcome.test.ts` and `src/runner.test.ts`.
