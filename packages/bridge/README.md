# @crafter/bridge

The Node wrapper around FreeCAD's headless `freecadcmd`, and the Python job scripts it runs (guidelines section 7). Last true on 24 December 2026, roadmap tasks P0.4, P0.5 and P0.6; amended for V1 D24 (unlinked solids in `parts.glb`).

Built and tested against FreeCAD 26.3.0 on macOS (spike S1, `docs/spikes/S1-bridge-on-macos.md`). Amended for roadmap V1.7: the backup convention as an export, and a stamp that leaves an existing duplicate alone. Amended the same day for the four reference designs: their rows in the fixture table and their test. Jobs today: `import`, `stamp` (roadmap V1.4). Not built yet: `set-parameters`, `clash`, `export`.

## May import

`@crafter/schema`. Nothing from an app. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9). It imports neither today.

## What it exports

| Export | What it is |
| --- | --- |
| `createBridge(options)` | A bridge with its own queue: `{ runner, importModel(input), stampModel(input) }` |
| `importModel(runner, input)` | Runs `import` on one model; returns `ImportOutcome` with the parsed `geometry.json` |
| `createJobRunner(options)` | The queue on its own: `run({ script, input, valueSchema, timeoutMs })` |
| `resolveFreecadcmdPath(settingsCommandPath?, env?)` | Which `freecadcmd` to use (below) |
| `interpretRun(evidence)` | The pure decision table from process end and result file to outcome |
| `readGlbJson(bytes)` | Reads a GLB's header, JSON chunk and BIN chunk, no dependency |
| `geometrySchema`, `Geometry`, `Part`, … | Zod schema and types of `geometry.json` |
| `resultFileSchema`, `JobFile` | The job file and result file contract |
| `stampModel(runner, input, hooks?)` | Runs `stamp` on one model and swaps the verified result into place; returns `StampOutcome`. `hooks` is a seam for tests only |
| `StampInput`, `StampOperation`, `stampOperationSchema`, `partCodePattern` | What a stamp is asked to do, and the code pattern it checks |
| `InterfaceDataMode`, `interfaceDataModes`, `defaultInterfaceDataMode` | What a stamp does about the model's interface data (below) |
| `defaultBackupsKept`, `backupFolderName`, `stampTempPrefix`, `stampTempSuffix` | The backup folder and the temporary file's name |
| `modelBackupFileName`, `modelBackupsOldestFirst`, `modelBackupsToRemove`, `modelStem` | The one backup convention (`src/backups.ts`, roadmap V1.7): a backup's name, and which backups the rotation deletes. Pure; the stamp and the server's `attachModel` both use them |
| `BridgeFailure`, `ImportFailure`, `StampFailure`, `StampRefusal` | The closed sets of failure reasons |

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
  crafter_model.py          parts, helpers, unlinked solids, unsupported objects, measures, fingerprints, Params
  crafter_checks.py         the model-convention checks ("check my model")
  crafter_size.py           finished size along the part (spike S2)
  crafter_glb.py            the parts.glb writer
  crafter_import.py         the import job
  crafter_stamp.py          the stamp job
  crafter_fcstd_zip.py      interface data carried across a headless save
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

### `geometry.json`, schema version 2

Version 2 (24 December 2026, roadmap V1.5) adds `unsupportedObjects` and `conventionFindings` at the end. Every field of version 1 keeps its name, type and meaning. Two inputs give a different result than version 1 did, because version 1 was wrong for them: PartDesign bodies without an ID are now unlinked solids, and an `App::Link` to a part no longer counts as a second object carrying its ID (both below). `parameters` now also reads a sheet labelled `Params` when none is named so.

Millimetres, FreeCAD axes, Z up. Floats are rounded to 6 decimals (directions to 9) on output only. No timestamps and no paths: two runs on the same file give byte-identical output.

```
schemaVersion        1
model                { sha256, fileName, documentName, objectCount }
freecad              { version: App.Version(), majorMinor }
mesh                 { file: "parts.glb", linearDeflectionMm, angularDeflectionRad, nodeCount }   (angularDeflectionRad absent in files written before spike S5)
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
parameters[]         every aliased cell of the Params sheet, by row: alias, cell, value, unit, comment
unsupportedObjects[] sorted by object name: objectName, label, typeId, reason, sourceObjectNames, solidCount
conventionFindings[] blocking first, then by code and object: code, severity, and the fields of that code
```

No mass: the bridge does not know the material (roadmap G1). Mass is computed in `packages/domain` from `volumeMm3` and the material's density.

A part is any object that carries its own `CrafterId` property, never decided by name, label or visibility. A part that is not exactly one valid solid is reported with its `problems`, not dropped, and the same problem is also a convention finding. "Its own" matters: an `App::Link` answers `hasattr(link, "CrafterId")` with its target's ID, so the job reads `PropertiesList`, not `hasattr`. Version 1 used `hasattr`, so a link to a stamped part stopped the import with `duplicate-ids` naming the part and the link.

`parameters`: the Params sheet is the spreadsheet whose object name is `Params`, or, when there is none, the one whose label is `Params`. FreeCAD's interface names a new sheet `Spreadsheet` and lets the owner change only its label, and an expression such as `Params.length` finds a sheet by its label as well. Labels are unique in a document, so the fallback finds at most one sheet. `value` is in `unit`. Units are FreeCAD's internal ones: `mm`, `mm^2`, `mm^3`, `deg`, `kg`, `s`; `null` for a plain number. A text cell, a cell in error, or any other quantity type has `value: null`. `comment` is column C of the same row, or null.

### Finished size (spike S2, FR-05, roadmap G6)

The smallest box that holds the part in its own orientation: the blank. A ring segment of the hex pendant is 271.4 × 410.0 × 45 mm along the model's axes and 45 × 60 × 473.427 mm along its own. `sizesMm` is sorted ascending; `axes[i]` is the direction of `sizesMm[i]` in the model's axes, sign fixed so the largest component is positive, the third the cross product of the first two. None of the three is called the length: which one runs with the grain is Crafter's fact (G6).

How (`crafter_size.py`): candidate frames from every ordered pair of planar-face normals, from each planar normal with the most perpendicular principal axis of inertia (cylinders), from the principal axes, and the global axes; each ranked by the box around the vertices and points along curved edges; those within 1 % of the best measured exactly with OCCT's optimal box on the rotated shape. `method` names the rule of the winning frame: `planar-faces`, `planar-face-and-principal-axis`, `principal-axes` or `global-axes`. Evidence, the full table and the cases where it is wrong (a flexible LED strip modelled as a closed band): `docs/spikes/S2-finished-size.md`.

### What is a part, an unlinked solid, an unsupported object, a helper (roadmap G3, V1 D2, V1.5)

The rule, in `crafter_model.classify`. Nothing in it names an object or reads visibility.

1. **Part**: any object with its own `CrafterId` property, whatever it is and whatever uses it.
2. **Consumed**: an object another object builds from through a link property: a boolean's `Base` and `Tool`, a fusion's `Shapes`, a body's `Group`, `Tip` and `BaseFeature`, a pad's `Profile`. Not consuming:
   - references: `AttachmentSupport`, `Support`, `Context`, `ExternalGeometry`, `ReferenceAxis`, `UpToFace`, `UpToFace2`, `UpToShape`, `UpToShape2`, `StartReference`, `MirrorPlane`, `Direction`, `Direction2`, `Axis`, `AxisLink`, `DirLink`, `AxisReference`, `LinkCopyOnChangeGroup`, `LinkCopyOnChangeSource`;
   - every hidden link property (type ending in `Hidden`) and every property whose name starts with `_`. A PartDesign feature points back at its own body through `_Body` (`App::PropertyLinkHidden`); counting it made every body "consumed by its own features";
   - groups and `App::Part` containers, which are not shape objects; and expressions, since every object reads `Params`.
3. **Repeats pass consumption through.** For an `App::Link` (and link elements and link groups), a Draft array or path or point array, a Draft clone, a `Part::Mirroring` and a `Part::Compound`, the source counts as consumed only when the repeat itself is consumed. A linked, arrayed or mirrored piece stays a piece of its own; a mirrored cutter fed to a boolean stays a helper.
4. **Unlinked solid**: a shape object (derived from `Part::Feature`) with no `CrafterId`, not a repeat or binder, not consumed, whose shape is exactly one valid solid.
5. **Unsupported object**: not consumed, no `CrafterId`, and either a repeat or a binder that holds at least one solid, or a shape object that holds several solids or one invalid solid. Link elements are left out; their link array is reported.
6. **Helper**: every other shape object without a `CrafterId`. `helperCount` keeps its version-1 meaning, "shape objects with no `CrafterId` that are not listed as unlinked", so it includes the features and sketches inside bodies and the unsupported objects that are shape objects (arrays, clones, mirrors, compounds, binders, bodies with several solids). Links are not shape objects and are not counted.

Results with this rule, each against an expected-result file worked out from the fixture's generator (`src/beginner-fixtures.test.ts`; the last four rows `src/reference-designs.test.ts`, whose expected-result files also hold regression pins for free-form parts, as each fixture's README says):

| Fixture | Parts | Unlinked | Unsupported | Helpers | Version 1 gave |
| --- | --- | --- | --- | --- | --- |
| `hex-pendant` | 28 | 0 | 0 | 55 | the same |
| `pinwheel-lamp` | 0 | 6 | 0 | 0 | the same |
| `partdesign-bodies` | `BaseBody` | `ArmBody`, `CapBody`, `PostBody` | 0 | 18 | 0 unlinked, 21 helpers: every body without an ID silently dropped |
| `repeats` | `Spacer` | `Bracket`, `Finial`, `PairLeft`, `PairRight`, `Peg`, `Rung`, `Slat`, `SpacerCopy` | `Array`, `Array001`, `BracketMirror`, `Clone`, `FootRail`, `Pair`, `SlatBinder`, `SlatLink`, `SpacerLink` | 10 | failed with `duplicate-ids` on `Spacer` and `SpacerLink`. Without that link: the mirror, the clone and the binder listed as parts; their sources, both arrays, the pattern body, the compound and its boxes and the link silent |
| `repeats` (copy) | | | | | `duplicate-ids`, `Spacer` and `Spacer001`; unchanged |
| `part-as-tool` | `Dowel` | `BaseFinished`, `Upright`, `UprightPeg` | 0 | 9 | both bodies silently dropped |
| `conventions` | `TwinBlocks`, `BrokenPiece`, `ShelfPad` | `Drawer`, `Plinth`, `Shelf` | `LooseBroken`, `LooseTwins` | 9 | `Shelf` dropped; `LooseBroken`, `LooseTwins`, `EmptyBody` silent; no finding of any kind |
| `starter` (V1.6) | 0 | `Base`, `CrossArm`, `Upright` | 0 | 12 | (new in V1.6) |
| `twist-floor-lamp` | 12 | 0 | 0 | 132 | (new, the reference designs) |
| `arc-floor-lamp` | 7 | 0 | 0 | 33 | (new, the reference designs) |
| `wave-shelf` | 79 | 0 | 0 | 153 | (new, the reference designs) |
| `square-beam-pendant` | 39 | 0 | 0 | 106 | (new, the reference designs) |

**Supported**, shown by a fixture:

- Part-workbench primitives and booleans, with cutters and blanks as helpers (`hex-pendant`, `pinwheel-lamp`).
- Free-form parts: PartDesign bodies made by additive and subtractive lofts through sketches (`twist-floor-lamp`, the blades and their LED strips); the common of cylinders and turned boxes (`arc-floor-lamp`); a sketch that is not attached, extruded and cut (`wave-shelf`, 67 slats). Two bodies with the same features, one turned 180° by its `Placement`, get the same shape fingerprint (the two blades). Part-workbench parts written four times with their expressions turned by 90° get one fingerprint per set of four (`square-beam-pendant`: three of the four beams, the fourth has the cable entry; eye bolts, nuts, ropes, channels, diffusers, strips).
- PartDesign bodies: each body listed once; its sketches, pads, pockets, patterns, datum planes and origin never listed (`partdesign-bodies`). The `CrafterId` on the body is the part, measured with the body's `Placement`: finished size, box and fingerprints are those of the placed body, and moving a body through a parameter changes its placement fingerprint only.
- A pattern inside one body that keeps it one solid, such as a row of holes (`BaseBody`).
- A sketch attached to a face of another body: the other body stays a piece (`CapBody` on `PostBody`).
- A piece with a `CrafterId` that is also the tool of a boolean (`Dowel`).
- Two pieces sized by the same parameters, neither using the other: the modelling guide's way to make a recess for another piece (`Upright`, `UprightPeg`).
- A simple copy (`Part::Feature` with a copy of the shape): a piece of its own, without the source's ID (`SpacerCopy`). It does not follow the parameters any more; nothing reports that.
- The source of every repeat stays a piece (`Slat`, `Rung`, `Peg`, `Finial`, `Bracket`, `PairLeft`, `PairRight`, `Spacer`).

**Reported**, by name, with a reason (unsupported objects) or a code (convention findings). All are shown by a fixture except `App::LinkGroup` and the path and point arrays, which are recognised by type and not built into any fixture.

**Not detected:**

- **A piece without an ID that is also used to build or cut another object** is a helper, and nothing reports it: the LED driver that cuts its own recess (`DriverBlock` in `part-as-tool`), a dowel that cuts its own hole, a body used as the tool of a PartDesign Boolean. Nothing in the file tells such a piece from a cutter. Visibility could, and is not used by decision (guidelines 7.1). The modelling guide's rule avoids the case: give such a piece its ID first, or size its recess from the same parameters instead of cutting with the piece.
- **Listed when it should not be:** a loose helper solid that nothing uses (a reference block, an old version kept aside). It shows at every import until it is deleted or given an ID (D8).
- **Repeats made by other workbenches** (Lattice2, BIM, add-ons) are not recognised. Their source is then consumed and silent, or the repeat is listed as an unlinked solid.
- **A reference stored in a property not in the list above** counts as consuming, so the object it points at is a helper.
- **Nested containers** (reasoned from the code, not in any fixture): a part whose containers' placements cancel out is not flagged, correctly; one whose own container has no placement but sits in one that does is flagged, naming the inner container.

The list is a proposal; the owner confirms each one before Crafter stamps it (guidelines 7.4).

### Unsupported objects

Each is `{ objectName, label, typeId, reason, sourceObjectNames, solidCount }`. `sourceObjectNames` names what a repeat or binder copies, sorted; it is empty for the last three reasons. An unsupported object is never a part and never an unlinked solid. The interface writes the sentence; suggested wording, with `{label}` (`{objectName}`) for the object, `{source}` for its sources and `{n}` for `solidCount`:

| `reason` | Object | Suggested wording |
| --- | --- | --- |
| `link` | `App::Link`, link group | {label} is a link to {source}. Crafter needs every piece as a solid of its own, with its own ID. Make the piece its own body, sized by the same parameters, and delete the link. |
| `array` | Draft array, of shapes or of links | {label} is an array of {n} copies of {source}. Crafter needs every piece as a solid of its own. Make one body per piece, sized by the same parameters, and delete the array. |
| `clone` | Draft clone | {label} is a clone of {source}. Crafter needs every piece as a solid of its own. Make the piece its own body, sized by the same parameters, and delete the clone. |
| `mirror` | `Part::Mirroring` | {label} is a mirror image of {source}. Crafter needs the mirrored piece as a solid of its own. Make it its own body, sized by the same parameters, and delete the mirror. |
| `compound` | `Part::Compound` | {label} joins {n} solids into one object. Crafter reads every piece on its own. Delete the compound; its pieces stay. Use a group to keep them together in the tree. |
| `binder` | `ShapeBinder`, `SubShapeBinder` outside a body | {label} is a live copy of {source}. If it is a piece, make it its own body. If it is reference geometry, move it into the body that uses it. |
| `pattern` | Body with a pattern or mirror feature and several solids | {label} is one body holding {n} separate solids, made by a pattern. Crafter needs one body per piece. Keep patterns for features within one piece, such as a row of holes. |
| `several-solids` | Any other shape with more than one solid | {label} holds {n} separate solids. Crafter needs one solid per piece. Split it into one object per piece, or join the solids if they are one piece. |
| `invalid-shape` | One solid that fails FreeCAD's validity check | {label} is not a valid solid, so Crafter cannot measure it. Recompute in FreeCAD and fix the feature that fails; Part → Check geometry shows what is wrong. |

### Convention findings ("check my model", guidelines 7.1)

Each is `{ code, severity, … }`; the code fixes the severity and the other fields (`conventionFindingSchema`). **`blocking`**: Crafter cannot work with this, because a size, shape or position would be wrong. **`warning`**: it works, but a parameter change, a re-import or a cut list will not do what the owner expects. Suggested wording:

| `code` | Severity | Fields | Suggested wording |
| --- | --- | --- | --- |
| `part-no-solid` | blocking | `crafterId`, `objectName` | {crafterId} ({objectName}) has no solid, so it has no size. Give the object a solid again in FreeCAD, or delete the part in Crafter. |
| `part-several-solids` | blocking | `crafterId`, `objectName` | {crafterId} ({objectName}) is several separate solids. A part is one piece. Split it into one object per piece. |
| `part-invalid-shape` | blocking | `crafterId`, `objectName` | {crafterId} ({objectName}) is not a valid solid, so its size cannot be trusted. Recompute in FreeCAD and fix the feature that fails. |
| `id-inside-body` | blocking | `crafterId`, `objectName`, `bodyName` | {crafterId} is on {objectName}, a feature inside the body {bodyName}. Crafter reads that feature, which lacks every later feature and ignores where the body is placed. The ID belongs on {bodyName}. |
| `repeat-object-has-id` | blocking | `crafterId`, `objectName` | {crafterId} is on {objectName}, which is a link, array, clone, mirror, compound or binder. A part must be a solid of its own. |
| `placed-by-container` | blocking | `crafterId` (or null), `objectName`, `containerName` | {objectName} sits in {containerName}, which is moved. FreeCAD stores the piece where it was before the move, so Crafter would show it in the wrong place. Take it out of {containerName}, or set {containerName}'s placement to zero and move the piece itself. |
| `no-params-sheet` | warning | `sheetNames` | This model has no spreadsheet called Params, so Crafter shows no parameters. Rename the sheet that holds the dimensions to Params, or add one. |
| `param-without-alias` | warning | `cell` | Cell {cell} of Params holds a number with no alias. Give it an alias so expressions can use it by name, or move it out of Params. |
| `param-without-comment` | warning | `alias`, `cell` | Parameter {alias} ({cell}) has no comment in column C. Write what it sets. |
| `literal-dimension` | warning | `objectName`, `property`, `valueMm`, `aliases` | {objectName} {property} is typed in as {valueMm} mm, the same value as {aliases}. If it should follow that parameter, enter the expression `Params.{alias}`; if not, leave it. |
| `body-without-solid` | warning | `objectName` | The body {objectName} has no solid yet, so Crafter ignores it. Pad its sketch, or delete the body. |
| `unit-system-not-mm` | warning | `unitSystem` | This file shows lengths in {unitSystem}. Crafter works in millimetres, so the numbers you read in FreeCAD will not match Crafter's. Set the document's unit system to Standard (mm, kg, s, °). |
| `not-at-z-zero` | warning | `minZMm`, `maxZMm` | Nothing in the model sits at Z = 0: it runs from {minZMm} to {maxZMm} mm. Move the model so its underside or mounting face is at Z = 0. |

How each check works, and its limits:

- Part problems come from the same test as `parts[].problems`.
- `id-inside-body`: the part's container (`getParentGeoFeatureGroup`) is a PartDesign Body and the part is not the body.
- `placed-by-container`: for a part or unlinked solid in an `App::Part` (or anything else that is not a body), the object's global placement differs from its own. The fix is to move the piece itself; Crafter does not try to read container placements.
- `param-without-alias`: any cell of the Params sheet that holds a number or a quantity and has no alias. Text cells (names, comments, headings) are not checked.
- `literal-dimension`: lengths that no expression drives, compared by absolute value with every length parameter, within 10⁻⁶ mm; zero never matches. Checked: the sizes of Part primitives (box, cylinder, cone, sphere, torus, prism, wedge); the `Length` of a pad or pocket whose type is "Length"; driving distance, radius and diameter constraints of sketches; `Placement.Base` x, y and z of objects that are not inside a body and not attached. Not checked: links, arrays, clones, mirrors, compounds and binders (their placement is set by the tool that made them); angles; any other property, because defaults (a pad's unused `Length2` is 10 mm) would be reported; numbers inside an expression (`Params.a + 5 mm`). A typed value that happens to equal an unrelated parameter is reported too, which is why this is a warning.
- `not-at-z-zero`: neither the lowest nor the highest point of all parts and unlinked solids is within 0.001 mm of Z = 0. Objects flagged `id-inside-body` or `placed-by-container` are left out, since their stored position is wrong. The highest point counts so that a pendant hung from a ceiling face at Z = 0 passes. Whether Z is up cannot be read from a file and is not checked.
- `unit-system-not-mm`: the document's `UnitSystem` property, new in FreeCAD 1.0, does not contain "(mm". Values inside the file are millimetres whatever it says; only what FreeCAD displays changes.

Judged not worth detecting: whether Z is up; dimensions typed into expressions; hidden objects (visibility is not used); a part with no `Params` reference at all (a bought component can legitimately have none).

### Fingerprints (roadmap G2)

Two values with two jobs. Both are `v1:` followed by the first 16 hex digits of the SHA-256 of a canonical text; the prefix changes if the definition does.

- **`shapeFingerprint`**: the same for congruent parts wherever they sit; changes when the shape changes. Built from volume rounded to 0.01 mm³, area to 0.01 mm², face count, edge count, and the three finished sizes sorted ascending, rounded to 0.001 mm. The sizes make it separate parts with equal volume, area and counts but different proportions; they are independent of position and orientation (S2: within 10⁻¹³ mm under random rotations). Ring segments 2 to 6 of the hex pendant share one; segment 1, with its cable hole, differs.
- **`placementFingerprint`**: changes when the part moves or turns. Built from the centre of mass and the axis-aligned box corners, each rounded to 0.001 mm. A turn that leaves both unchanged (a cylinder about its own axis, a symmetric part by 180°) leaves the part occupying the same space and is not reported.

Rounding steps are about a million times the numeric noise measured on 24 December 2026: the shapes stored by FreeCAD 1.1.3 and the same shapes recomputed by 26.3 differ by at most 1.2 × 10⁻⁹ in volume, area, centre and box. A value lying within that noise of a rounding boundary (a half step, 0.0005 mm) could flip after a recompute; designed dimensions do not sit there.

Known limits: a mirror image has the same `shapeFingerprint` as the original (left and right pieces group together; the owner confirms groups, guidelines 6.4). Two different shapes with equal rounded volume, area and counts would collide. A hole moved inside a part keeps volume, area, counts and blank, so the shape fingerprint stays and only the placement fingerprint changes (centre of mass): moving the post in `partdesign-bodies` moves the base's cable hole, and the base reads as moved, not reshaped (tested).

## `parts.glb`

**Nodes.** First one node per part that has a solid, named by its `CrafterId`, in `geometry.json` order (sorted by ID). Then, since 24 December 2026 (roadmap V1 D24), one node per unlinked solid, named `unlinked:` followed by its FreeCAD object name (`unlinked:Plank1`), in `geometry.json`'s `unlinkedSolids` order (sorted by object name). A FreeCAD object name has no `:`, so the two kinds of name cannot collide with each other; a viewer must still tell them apart by the node's glTF `extras`, never by the name:

```
part node       { "name": "P-001",          "mesh": i, "extras": { "crafter": { "kind": "part",     "crafterId": "P-001" } } }
unlinked node   { "name": "unlinked:Plank1", "mesh": j, "extras": { "crafter": { "kind": "unlinked", "objectName": "Plank1" } } }
```

The scene lists every node, parts first. Each mesh has the node's name and one primitive: `POSITION` (with min and max), `NORMAL`, and `indices` (16-bit, 32-bit above 65,535 vertices). An unlinked solid is meshed exactly as a part (same tessellation, same coordinate convention below), so it can be drawn in place, as the dashed outline of D24. A part or solid whose tessellation is empty gets no node. No materials: the viewer colours parts from the design system's `part` tokens. A model with no parts and no unlinked solids gives a valid GLB with an empty scene and no BIN chunk. `asset.extras` repeats the convention, the node naming and the deflection. The file is deterministic: two imports of the same model give byte-identical files, with or without unlinked solids (tested on both fixtures).

`geometry.json` is unchanged by D24 (schema version 2): `mesh.nodeCount` still counts the part nodes only, and the unlinked solids that have nodes are those listed in `unlinkedSolids`. The job's own summary (`ImportSummary.glb`) carries `nodeCount` (parts) and `unlinkedNodeCount`.

**Coordinate convention.** glTF 2.0 as the specification says: **metres, +Y up**, right-handed. A FreeCAD point (x, y, z) in millimetres is written as **(x / 1000, z / 1000, −y / 1000)**; normals map the same way without the scale. This is a rotation (no mirror), so triangle winding is kept. Vertices are in **world coordinates**; nodes have **no transform**. So a part's `axisAlignedBox` in `geometry.json`, min (x₀, y₀, z₀) and max (x₁, y₁, z₁) mm, is the mesh box min (x₀, z₀, −y₁) / 1000 and max (x₁, z₁, −y₀) / 1000 m. `geometry.json` stays in millimetres with Z up. To show a part in model axes, a viewer either reads positions as they are (Y up, metres) or puts every node under one group scaled by 1000 and turned +90° about X.

**Tessellation.** Both deflections come from the job, never from a FreeCAD preference: linear 0.1 mm and angular 0.5 rad by default (`ImportInput.linearDeflectionMm`, `ImportInput.angularDeflectionRad`), and both are recorded in `geometry.json`'s `mesh`. The angular one is the largest angle between neighbouring facets of a curved face; 0.5 rad is FreeCAD's own on-screen default. Without it `Part.Shape.tessellate` used about 0.05 rad, so every circle got about 126 segments however small it was: spike S5 found a 9 mm chain link of 31,752 triangles, and a 254-part model of 1.2 million that froze the model view for over a second. Each part's shape is copied without any triangulation stored in the file and triangulated with `MeshPart.meshFromShape` at both deflections; FreeCAD's per-face triangles are then joined into one primitive. Normals are averaged over the triangles of each B-rep face only, so edges between faces stay sharp. The triangles face outwards: the test checks every part's mesh volume against its solid's, within 3 % (a thin round part's polygon is a little smaller than its circle: the 1.5 mm cables lose about 1 %), and within 0.2 % for the flat-faced ring segments. On the fixtures the change cut triangles by 60 to 80 %: hex pendant 9,024 to 1,792, wave shelf 23,196 to 6,924, twist lamp 27,872 to 10,986.

**Why the bridge writes the GLB itself, not FreeCAD's `Import.export`.** Measured on the hex pendant, 0.1 mm, three runs each (`spikes/glb-writer-choice/`):

| | `Import.export` after relabelling | Own writer (`crafter_glb.py`) |
| --- | --- | --- |
| File size | 308,976 bytes (JSON chunk 143,540) | 183,572 bytes (JSON chunk 18,520) |
| glTF primitives | 331, one per B-rep face | 28, one per part |
| Nodes | 29: a root named after the document, 28 part nodes | 28 part nodes, no root (and, since D24, one per unlinked solid; the hex pendant has none) |
| Triangles | 4,992 | 4,992 |
| Node names | Labels: correct only because every label was first neutralised, then set, then checked | `CrafterId`, no label touched |
| Time, whole step | 32 to 37 ms (relabel 0.4, tessellate 25, export 6 to 11) | 67 to 75 ms |
| Byte-identical on a second run | not checked | yes (tested) |

The relabelling route worked here (no label was renamed). The own writer was chosen anyway: node names do not depend on FreeCAD's undocumented label rules, which silently rename duplicates; three.js makes one `Mesh` per primitive, so the viewer gets 28 meshes instead of 331 and picking, highlighting and dimming work per part with no walking up the tree; the file is 41 % smaller; units, axes and transforms are fixed by this code, not by whatever a future FreeCAD exporter does. The cost: about 35 ms more per import, about 160 lines of Python to own, and normals that are averaged rather than exact. This departs from spike S1's recommendation 8 ("the fallback writer is not needed"), on the numbers above.

## The `stamp` job

The first job that writes a model (guidelines 7.3, roadmap V1.4, decision D7; FR-58, FR-61). It sets a permanent `CrafterId` on named objects, with codes the server allocated, and clears it from a named object (the copy in a duplicate pair). Node side `src/stamp.ts`; FreeCAD side `freecad/crafter_stamp.py` and `freecad/crafter_fcstd_zip.py`; tests in `src/stamp.test.ts`, with the test-only jobs `testing/crafter_test_inspect.py` (zip entries and property declarations) and `testing/crafter_test_partdesign.py` (a one-body PartDesign model built at test time).

Input (`StampInput`): `modelPath` (absolute, ends in `.FCStd`), `expectedSha256` (`geometry.json` `model.sha256` from the last import), `operations` (one or more of `{ op: 'set', objectName, crafterId }` and `{ op: 'clear', objectName }`), `interfaceData` (default `carry-over`, below), `backupsKept` (default 5), `timeoutMs`. Codes must match `P-` and at least three digits, never `P-000` (guidelines 6.3); the pattern is repeated here and in the job, because the bridge does not depend on `packages/schema`. Running `import` afterwards is the caller's job.

### The safety steps

1. Node reads the model once and hashes those bytes; the hash must equal `expectedSha256` (`model-changed`, stage `before-copy`). It records the modification time, size and inode.
2. Those bytes are written to a working copy in a new private folder under the system temporary folder, with the model's own file name (FreeCAD names the document after the file it opens). FreeCAD never opens the owner's file.
3. The job, all or nothing: checks every operation before applying any (`operations-refused`, with one `StampRefusal` per refused operation); refuses a model with objects not recomputed when it was saved (`model-stale`), because recomputing them would change geometry the owner has not seen; applies the operations; recomputes; validates that no object is in error (`recompute-failed`), that no shape object moved or changed shape (`geometry-changed`: counts exact, lengths within 1e-6 mm, volume and area within 1e-9 relative), that every object with a `CrafterId` is exactly one valid solid (`invalid-parts`), that the operations put no ID on a second object (`duplicate-ids`) and that the IDs are exactly what the operations imply. It saves with `saveCopy()` to a new path in the private folder (`saveAs()` would rename the document after that path), adds the interface data (below), closes, reopens the written file and reads the IDs, object count and states back (`verification-failed`).
4. Node checks the written file's hash against the job's, copies it into the model's folder as `.crafter-stamp-<random>.FCBak` (same volume, so the rename is atomic; hidden; git and FreeCAD's open dialog ignore `.FCBak`; FreeCAD's own backup clean-up only touches names that start with the model's name), flushes it, and reads it back. Immediately before the swap it compares the model's modification time, size and inode (`moved: 'mtime-or-size'`) and then its hash (`moved: 'hash'`) with step 1 (`model-changed`, stage `before-swap`). Then the old file is hard-linked into `backup/` (copied where hard links are not supported) and the new file is renamed over the model: at every moment the model's path names either the whole old file or the whole new one.
5. `backup/` keeps the last `backupsKept` files named `<model name>.<YYYYMMDD-HHMMSS-mmm>[-n].FCStd` (UTC); older ones of the same model are deleted, other files are never touched. The rule is `src/backups.ts`, which the server's `attachModel` uses too, so a model replaced by an upload and one replaced by a stamp are kept and rotated as one set. The model's hash is read back after the swap and returned (`model-changed`, stage `after-swap`, if it moved again in between).

On every failure the model is byte-identical and nothing is left beside it: the private folder and the temporary file are removed in a `finally`, and FreeCAD only ever writes inside the private folder. Not covered: the Node process itself being killed between step 4's copy and the rename, which leaves one `.crafter-stamp-*.FCBak` beside the model, safe to delete. A set of the code an object already has is a no-op; when every operation is one, nothing is written (`changed: false`, no backup). A code on another object is refused even when that object is cleared in the same call. **A duplicate the model already has is left as it was** (V1.7): the validation refuses only a duplicate the operations made, a new one or one with an object added (`worsened_duplicates` in `crafter_stamp.py`). So duplicated IDs can be settled one code at a time, clearing one code's copies while another code is still on two objects; before V1.7 such a stamp was refused with `duplicate-ids` and all had to be cleared in one call. Adding an object to a duplicate stays impossible: a set of a code another object carries is refused first (`code-in-use`). The stamped file keeps the model's permission bits; macOS extended attributes (Finder tags) are not carried.

The property is added exactly as the hex pendant generator adds it: `App::PropertyString` `CrafterId`, group `Crafter`, tooltip `Permanent part ID. Never reuse or renumber.` (the test compares the declaration with the fixture's). Clearing removes the property. Recompute is FreeCAD's ordinary `doc.recompute()`: setting the property touches the object, so it and whatever depends on it are recomputed (one object for a plain solid).

Two identical stamps of identical inputs give files whose entries are byte-identical in content, but the files differ: FreeCAD stamps its zip entries with the save time (two-second resolution). The carried interface entries keep their original times.

### Interface data

A `.FCStd` is a zip. **A headless save writes no interface data.** Measured on both fixtures (FreeCAD 26.3.0, `saveCopy()` with and without a change): the original's `GuiDocument.xml`, every file it refers to (`ShapeAppearance*`, `LineColorArray*`, `PointColorArray*`: 18 entries in the pinwheel lamp, 249 in the hex pendant) and `thumbnails/Thumbnail.png` are all missing from the output. Everything else is kept, in the same order: `Document.xml` changes only in `ProgramVersion`, the document label (set from the file name on opening), a status bit on `Visibility`, and the stamped property; every `*.Shape.brp` is rewritten with the same geometry (OCCT 8 sets one more shape flag). The interface writes its part last, so the original's entries from `GuiDocument.xml` to the end are exactly the interface's, and none of those names occurs in a headless save.

`interfaceData` decides what to do:

| Mode | Does | Cost |
| --- | --- | --- |
| `carry-over` (default) | Copies the original's entries from `GuiDocument.xml` to the end into the stamped file, after FreeCAD's own entries, byte for byte and without reading them (`crafter_fcstd_zip.py`). Refuses (`interface-data-conflict`) if a carried name is also one FreeCAD wrote. The job checks the carried bytes in the written file against the original's | The bridge writes zip entries FreeCAD did not write in this run. Whether FreeCAD's interface reads the result as before is **not verified**: it needs the interface |
| `drop` | Keeps FreeCAD's headless save as it is | The owner's colours, display modes, camera, tree state and thumbnail are gone from the stamped model, on every stamp |

The default is `carry-over` because `drop` loses the owner's work for certain on every stamp, while `carry-over` is a mechanical copy whose only unverified part is how the interface reads it. A stamp changes no object's name, adds or removes no object, and changes no geometry (checked), so the carried view data still describes the same objects; the carried thumbnail still shows the same geometry. A newly stamped object's view state is whatever was carried for that object; it cannot be checked headless. The owner decides between the modes (roadmap V1.4); a file only ever saved headless has no interface data, and both modes give the same file.

### Failure reasons

Besides the bridge's own (`freecad-not-found`, `timeout`, `no-result-file`, `invalid-result`, `version-mismatch`, `script-error`, `unexpected-exit`): `invalid-input` (`field`), `model-not-found`, `model-unreadable`, `model-changed` (`stage`: `before-copy`, `in-job`, `before-swap`, `after-swap`; `moved`: `hash` or `mtime-or-size`), `model-stale` (`objectNames`), `operations-refused` (`refusals`: `object-not-found`, `already-stamped` with `existingCrafterId`, `code-in-use` with `otherObjectNames`, `no-id`, `invalid-code`, `repeated-object`, `repeated-code`, `cannot-clear`), `recompute-failed`, `geometry-changed` (`objectNames`), `invalid-parts` (`parts` with `problems`), `duplicate-ids` (`duplicates`), `interface-data-conflict` (`entryNames`), `verification-failed` (`stage`), `swap-failed` (`step`: `copy`, `backup`, `rename`). `diagnostics` is null when the job never ran.

### What the guards do not protect against (spike S6)

Crafter cannot tell whether the model is open in FreeCAD. If it is, FreeCAD keeps the old document in memory; when the owner saves there after a stamp, FreeCAD writes the old document over the stamped file and the new IDs are gone. No check here can prevent that. It shows at the next import: the hash differs and the IDs are missing. A save in FreeCAD between Crafter's checks is caught (tested headless, by changing the file between the job and the swap); a save in the microseconds between the last check and the rename is not. Evidence and the interface half of the test: `docs/spikes/S6-stamp-while-open.md`.

`src/stamp.test.ts` runs in parallel with `src/freecad.test.ts` (Vitest runs the files of a project in parallel), so two `freecadcmd` processes can run at once during tests; each has its own `FREECAD_USER_HOME` and its own files.

## Tests

```
pnpm test                               # everything, bridge and browser tests included
pnpm test:unit --project bridge         # this workspace only
CRAFTER_SKIP_FREECAD=1 pnpm test:unit   # skip every test that starts FreeCAD
```

The FreeCAD tests are in `src/freecad.test.ts`, `src/stamp.test.ts` (with, since V1.7, two duplicated IDs settled one stamp at a time), `src/beginner-fixtures.test.ts` and `src/reference-designs.test.ts`. The last imports the four reference designs (`fixtures/twist-floor-lamp`, `arc-floor-lamp`, `wave-shelf`, `square-beam-pendant`) and checks each against its expected-result file, and that it has parts `P-001` onwards without a gap, each one solid with all four hints, no unlinked solid, no unsupported object, no convention finding, no stale object, one `parts.glb` node per part, byte-identical output on a second import and an unchanged file; it ends by checking the four committed hashes (`src/testing/fixtures.ts`). The reading and comparing of expected-result files is shared by both fixture tests (`src/testing/expected-result.ts`). `src/backups.test.ts` tests the backup naming and rotation without FreeCAD. Vitest runs the files in parallel, so several `freecadcmd` processes can run at once, each with its own `FREECAD_USER_HOME` and files. Without `CRAFTER_SKIP_FREECAD=1` a missing FreeCAD fails them; with it they are skipped and the test named "FreeCAD integration tests were SKIPPED" prints a warning (a normal run names it "… ran"). Each test copies the fixture it needs into a new temporary folder; a variant model (a duplicated ID, a changed parameter) is made by `freecad/testing/crafter_test_variant.py` with `saveAs()` to a new path. The suite ends by checking that no `__pycache__` exists under `freecad/` and that both committed fixtures have their committed SHA-256. The whole bridge suite takes about 20 s.

Pure parts (the outcome table, path resolution, a missing `freecadcmd`) are tested without FreeCAD in `src/outcome.test.ts` and `src/runner.test.ts`.
