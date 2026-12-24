# Spike S1: the bridge on macOS with FreeCAD 26.3.0

Result of spike S1 (guidelines section 13), roadmap task P0.2. Run and written on 24 December 2026. Last true on 24 December 2026.

**Verdict.** The headless bridge works on this Mac with FreeCAD 26.3.0, and the planning-phase evidence holds: custom properties, expressions, parameter recompute, STEP and GLB export, label-as-node-name. Six behaviours differ from what the documents assume, and three of them would break a naive bridge silently: an uncaught Python exception exits with code 0; a script whose file name matches a bundled Python module (`build.py`) does not run at all and also exits 0; `PYTHONDONTWRITEBYTECODE` is ignored. The consequences are in section 4.

## 1. Question

As worded in guidelines section 13: does the bridge behave the same with FreeCAD on macOS as in the Linux tests, and where is `freecadcmd` in the app bundle?

Broken down for P0.2 into seven questions: the generators, STEP and GLB export, settings isolation, stdout content, process behaviour, whether opening a file changes it, and anything else that differs from guidelines section 12 and handover sections 5 and 9.

## 2. Method

**Machine.** The owner's Mac: Apple silicon (arm64), macOS 26.7.3 (25G342).

**FreeCAD.** `/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd`, 26.3.0, build 20261203, revision `bdfd04f9`. Bundled Python 3.13.18 (conda-forge build), OCCT 8.0.2, Qt and PySide 6.11.3, Boost 1.90. The fixtures were saved by FreeCAD 1.1.3 (OCCT 7.9).

**Harness.** Everything ran in a scratch folder under `mktemp -d`. Fixture files and generator scripts were copied there first and the copies checked byte-identical by SHA-256; nothing under `fixtures/` was opened in place. Every run had `FREECAD_USER_HOME` set to a new empty folder, except the comparison in 3.3, which used a copy of the owner's settings. No run started the FreeCAD interface.

macOS has no `timeout`, so every `freecadcmd` run went through `spikes/s1-bridge-on-macos/run_fc.py` (system `python3`): it starts `freecadcmd` in its own session with stdin on `/dev/null`, sends SIGTERM to the process group at the timeout and SIGKILL 5 seconds later, checks the group for survivors after exit, and records exit code, wall time and files created under `FREECAD_USER_HOME`.

**To repeat.** From the repository root:

```
spikes/s1-bridge-on-macos/repeat.sh                       # isolated settings only
spikes/s1-bridge-on-macos/repeat.sh --with-owner-config   # also against a copy of the owner's settings
```

It copies everything into a new scratch folder, runs every check below, and ends by confirming the fixture hashes and `git status -- fixtures/`. The probes it runs are in `spikes/s1-bridge-on-macos/probes/`. One run by hand looks like this:

```
H=$(mktemp -d)
FREECAD_USER_HOME=$H CRAFTER_FIXTURE=/scratch/hex_pendant_test.FCStd \
  python3 spikes/s1-bridge-on-macos/run_fc.py --out /scratch/runs/verify --timeout 300 -- /scratch/verify.py
```

## 3. Result

### 3.1 The generators (question 1)

**Run as the fixture READMEs say (`freecadcmd generator/build.py`), neither generator runs.** Exit code 0, nothing on stderr, no `build.log`, no model, in 0.14 s.

Cause: `freecadcmd` does not execute a `.py` argument as `__main__`. It appends the script's folder to the **end** of `sys.path` and imports the script as a module named after the file (`__name__ == "info"` for `info.py`). The bundle ships the PyPA `build` package in `lib/python3.13/site-packages/build`, which comes first on `sys.path`, so `build` resolves to it and the fixture script never runs. Checked with one-line scripts of each name: `build.py` and `json.py` do not run; `import.py`, `stamp.py`, `clash.py`, `export.py`, `set-parameters.py`, `verify.py`, `Import.py` and `crafter_import.py` do.

With byte-identical copies renamed `hex_build.py` and `pin_build.py`:

| Run | Result |
| --- | --- |
| Hex pendant build | Exit 0, 2.7 s. `build.log` ends `ALL OK True parts 28`. All five parameter sets valid, no overlaps; ring box 808.3 × 700.0 × 45.0 mm as designed; segment 1: 31 faces, 939,360 mm³ |
| `verify.py` on the rebuilt file, against the committed `.parts.json` | **PASS**: 87 objects, 28 parts, 28 unique IDs, 548 expressions; `manifest compare \| differences []` |
| Pinwheel build | Exit 0, 0.2 s. Plank 1400 → 1200 → 1400 mm valid, no overlaps, height 1675.8 mm. Writes `headless.FCStd`, `lamp.step`, `lamp.glb` |

The rebuilt hex pendant is 175,167 bytes against 220,325 for the committed one; the difference is the interface pass (`gui.py`), which was not run.

`gui.py` (both fixtures) and `shots.py`: **not run; they need the owner present**, because on macOS they open real windows.

### 3.2 STEP and GLB export (question 2)

**STEP works headless.** 38,588 bytes, 920 entities, AP214 (`AUTOMOTIVE_DESIGN`), `SI_UNIT(.MILLI.,.METRE.)`, 6 `MANIFOLD_SOLID_BREP`, one `PRODUCT` per object named by its label, writer "Open CASCADE STEP processor 8.0". Same structure as the committed 1.1.3 file.

**GLB works headless, but only after tessellation, and `build.py` does not tessellate.** Its `lamp.glb` is 796 bytes: 7 nodes, **0 meshes**, empty BIN chunk. OCCT writes `RWGltf_CafWriter skipped node '<label>' without geometry data` for each object, to stderr and stdout, and the script still prints `glb ok`. The committed `lamp.glb` was made by `gui.py`, which tessellates first.

Tessellated (`Shape.tessellate(tol)` on each shape, then `Import.export`), the exporter behaves as follows, on both fixtures:

| Property | Observed |
| --- | --- |
| Node names | The object's `Label`. With labels set to `CrafterId` on an unsaved working copy of the hex pendant: exactly 28 mesh nodes, `P-001` to `P-028`, in document order (`… P-021, P-025, P-022, P-026 …`), not ID order |
| Root | One root node named after the document (`hex_pendant_test`, the file name without extension); every part is a direct child |
| Units | **Metres.** P-001 (segment 1, axis-aligned): mesh extent 0.4734 × 0.045 × 0.06, i.e. 473.4 × 45 × 60 mm. Pinwheel plank 0.14 × 1.4 × 0.022 for 140 × 1400 × 22 mm |
| Up axis | **Y up.** FreeCAD (x, y, z) is written as glTF (x, z, −y): the pinwheel base at FreeCAD (−160, −160, 0) mm is node translation (−0.16, 0, 0.16) |
| Placement | A part's own `Placement` becomes the node's `translation` and `rotation`; vertices are in the part's local frame. Boolean results with an identity placement carry world coordinates in the vertices |
| Mesh structure | **One glTF primitive per B-rep face.** Hex pendant: 28 meshes, 331 primitives (P-001 has 31, its face count). The 1.1.3 file has the same structure |
| Attributes | `POSITION`, `NORMAL`, indices. No materials or colours: headless there is no view provider |
| Size | Hex pendant, tolerance 0.1 mm: 308,988 bytes (JSON chunk 143,552, BIN 165,408), 4,992 triangles; tessellate 0.03 s, export 0.006 s. Pinwheel, 0.5 mm: 161,352 bytes, globe 8,002 triangles (the 1.1.3 GUI-made file has 2,556 for the globe at the same nominal tolerance; cause not established) |

Labels are not free text: **FreeCAD silently makes them unique.** Setting a second object's label to `P-002` gave `P-003`; setting a helper to `P-003` and then a part to `P-003` gave the helper `P-004` and the part `P-005`. No error, no message.

### 3.3 Isolated settings versus the owner's settings (question 3)

`FREECAD_USER_HOME` makes FreeCAD use a flat layout in that folder: `user.cfg`, `system.cfg`, `temp/`, `CrashReports/`, `Material/`. The owner's own settings live in `~/Library/Preferences/FreeCAD/v26-3/user.cfg` and `~/Library/Application Support/FreeCAD/v26-3/`. For the comparison, both were copied into one scratch folder in the flat layout and `FREECAD_USER_HOME` pointed at the copy.

`verify.py` against a fresh copy of the hex pendant, six runs each way:

| | Isolated (empty folder) | Copy of owner's settings |
| --- | --- | --- |
| `verify.log` | PASS; identical bytes in all 12 runs | Same |
| stdout | 4-line banner; identical bytes | Same |
| stderr | Empty | Empty |
| Wall time | 1.48 s typical (first three runs 2.0, 2.4, 2.0 s) | 1.51 to 1.61 s |
| Files changed in the settings folder | Creates `user.cfg` (1,146 bytes), `system.cfg`, empty `temp/` | **Rewrites `user.cfg`** (re-serialised, adds a `Path` group), adds `system.cfg`, and **moves the owner's crash report into `CrashReports/archive/`** |

`freecadcmd` saves `user.cfg` and `system.cfg` on every normal exit ("Saving user parameter...done" in its log). Without isolation, every bridge job would rewrite the owner's real FreeCAD settings, including while the FreeCAD interface is open and writing the same file.

Isolation is not complete: `sys.path` still contains `~/Library/Application Support/FreeCAD/Mod` even with `FREECAD_USER_HOME` set. That folder does not exist on this Mac today; an add-on installed there later would be importable by bridge scripts. FreeCAD's log shows module initialisation looking only in the bundle and in `$FREECAD_USER_HOME/Mod`.

The owner's `user.cfg` holds interface settings and `Units/UserSchema = 0` (the default), so no difference in results was expected, and none was seen. A preference that changes output, such as the unit schema used to format quantities, would differ between the two modes; that case was not constructed.

### 3.4 What `freecadcmd` prints (question 4)

During `verify.py` (three full recomputes) and the hex build (five), stdout holds exactly the banner, 173 bytes:

```
FreeCAD 26.3.0, Libs: 26.3.0R20261203 (Git shallow)
(C) 2001-2026 FreeCAD contributors
FreeCAD is free and open-source software licensed under the terms of LGPL2+ license.

```

**No recompute progress**, through a pipe and under a pseudo-terminal (`script -q`) alike. What else appears: the script's own `print` output; OCCT STEP transfer statistics with ANSI colour codes, each line twice (once prefixed `OCCT:`); OCCT warnings such as the GLB `skipped node` lines, on stderr and stdout. Ordering is not preserved: in the pinwheel run the script's `print` lines come before the banner. After `os._exit()` even the banner is lost, because buffered stdout is never flushed.

Errors go to stderr as one line: `Exception while processing file: <path> [<message>]`, with no traceback for the script's own exception. `--log-file <path>` writes FreeCAD's full log (about 200 lines: configuration, paths including `PATH`, module init, exit) to a file of the caller's choice.

### 3.5 Process behaviour (question 5)

| Script does | Exit code | Stays alive | stderr |
| --- | --- | --- | --- |
| Finishes normally | 0 | No | Empty |
| Raises an uncaught exception | **0** | No | `Exception while processing file: … [probe: uncaught exception]` |
| Has a syntax error | **0** | No | `Exception while processing file: … ['(' was never closed …]` |
| Script path does not exist | **0** | No | `… [Unknown file: …]` |
| `sys.exit(3)` | 3 | No | Empty |
| `os._exit(3)` | 3 | No | Empty; stdout empty too |
| Sleeps past the timeout | −15 (SIGTERM ended it; SIGKILL not needed) | No survivors in the group | — |

The same holds for `.FCMacro` files (raise → 0, `sys.exit(3)` → 3).

- **`freecadcmd` never stayed alive after a script ended**, in any case above. It does wait forever in one case: started with no script argument, it enters an interactive console and reads stdin. With stdin on an open pipe it was still running after 15 s; with stdin on `/dev/null` it exits at once.
- **Spaces and non-ASCII in paths work**: a script at `…/dir with spaces/script name.py`, and a script `…/knihovna ž č/návrh 1/scripts/otevři model.py` opening `model.FCStd` in the same tree.
- **Extra command-line arguments are dangerous.** Every positional argument is processed as a file after the script, by extension: `notes.txt` and a missing `nothere.txt` were handed to the FEM Z88 mesh importer, which raised a `TypeError` (exit still 0); a `.FCStd` argument is opened as a document. An unknown option (`--foo`) makes `freecadcmd` print its usage and exit 1 **without running the script**. `--pass` did not help: the option after it was still rejected. **Environment variables are the safe channel**, confirmed.
- **`PYTHONDONTWRITEBYTECODE=1` does not stop `__pycache__`.** The embedded interpreter runs with `sys.flags.ignore_environment = 1`: `PYTHONDONTWRITEBYTECODE`, `PYTHONPYCACHEPREFIX` and `PYTHONPATH` are all ignored, though they are visible in `os.environ`. What does work: a `.FCMacro` file is executed as `__main__` and leaves no `__pycache__`; and `sys.dont_write_bytecode = True` set inside the script covers everything it imports or runs with `runpy`.
- **`App.Version()`** returns a list of eight strings:
  `['26', '3', '0', '20261203 (Git shallow)', 'Unknown', '2026/12/03 15:07:02', '(HEAD detached at bdfd04f95)', 'bdfd04f951df2520c80ef7229a83e37b1d89d4a2']`.
  Major and minor are `v[0]` and `v[1]`, as strings. `App.ConfigGet("BuildVersionMajor")` and `"BuildVersionMinor"` give the same. `freecadcmd --version` prints `FreeCAD 26.3.0 Revision: 20261203 (Git shallow)` in 0.03 s and writes no settings files, so the wrapper can check the version before a job.
- **Timing**, hex pendant: open 0.125 s, recompute of every object 0.17 s, close 0.002 s; the whole process 0.37 s. A trivial script takes 0.06 to 0.07 s end to end. `verify.py`, which adds a pairwise overlap check over the 28 parts in each of three states, takes 1.5 s. The pinwheel lamp opens in 0.08 s.

### 3.6 Opening without saving (question 6)

Opening, recomputing every object and closing without saving left both fixtures **byte-identical** (SHA-256 unchanged, three runs each) and the modification time unchanged. **No sibling files** appeared beside the model while it was open or after: no `.FCBak`, no `.FCStd1`, no lock file. The same holds for a `.FCStd` opened as a command-line argument.

While a document is open, FreeCAD keeps a transient folder at `$FREECAD_USER_HOME/temp/FreeCAD_Doc_<uuid>_…`. It is removed on a normal close. **After a timeout kill it is left behind**, and the settings files are not saved.

Saving, which only the `stamp` and `set-parameters` jobs will do: `save()` in place creates a timestamped backup beside the file, `pinwheel_lamp_test.20261224-155454.FCBak`, with the default preference. A second save in the same second created no second file. `saveAs()` to a new path created no backup.

### 3.7 Other differences from the documents (question 7)

| Document says | Observed on 26.3.0, macOS |
| --- | --- |
| Guidelines 7.2, 12: `freecadcmd` prints recompute progress to stdout | Not reproduced. Banner only (3.4). The rule "never parse stdout" stands for the other reasons in 3.4 |
| Guidelines 12: mesh export is empty unless each shape is tessellated first | Confirmed |
| Guidelines 12: GLB node name is the object's `Label` | Confirmed, with the caveat that labels are made unique silently (3.2) |
| Guidelines 12: custom properties survive save and reopen | Confirmed on a file saved by 1.1.3 and on one saved by 26.3 (28 unique IDs each) |
| Guidelines 12: expressions survive; a parameter change recomputes headless | Confirmed: `ring_af` 700 → 800 → 700 in `verify.py`; 520 to 1200 mm in the build |
| Guidelines 12: hidden-on-open, group visibility, recovery dialog | Not tested: interface only |
| Handover 3: the fixture scripts are portable | False on 26.3 as written: `build.py` is shadowed (3.1) |
| Handover 9: paths go through environment variables because FreeCAD may open arguments as files | Confirmed, and worse: unknown options stop the script from running at all (3.5) |
| Handover 9: interface scripts end with `os._exit(0)` | Not tested (interface). Note that `os._exit` loses buffered stdout |
| Roadmap V0, P0.4: jobs run with `PYTHONDONTWRITEBYTECODE=1` | Does not work (3.5) |
| Roadmap V0, P0.8: "the scene holds 28 meshes" | At glTF level there are 28 mesh nodes, but three.js's loader makes one `Mesh` per primitive: 331 for the hex pendant, grouped under 28 named nodes |
| Fixture READMEs: `freecadcmd generator/build.py` | Does nothing on 26.3 (3.1) |
| Pinwheel `build.py` prints `glb ok` | The GLB it writes has no meshes (3.2) |
| `.gitignore` expects `*.FCStd1` backups | 26.3 names backups `<name>.<YYYYMMDD-HHMMSS>.FCBak`; `*.FCBak` already matches them |

### 3.8 Not covered

- `gui.py`, `shots.py` and the interface: not run, by instruction; they need the owner present.
- FreeCAD 1.1.3 on this Mac, or 26.3 on Linux: not available, and Docker was out of scope. Where 26.3 differs from a planning note (recompute progress), it cannot be said whether the difference is the version or the platform.
- A preference that changes headless output, such as a non-default unit schema: not constructed.
- Concurrent use: a bridge job while the FreeCAD interface has the same file or the same settings open (spike S6).
- A job killed in the middle of a save.

## 4. Consequence

**S1 is closed** for the headless bridge. Guidelines sections 7.2, 12 and 13 are updated in the same change. For the bridge (P0.4 and P0.6):

1. **Success is a result file, never an exit code.** Exit 0 happens for uncaught exceptions, syntax errors and a missing script. The wrapper treats a missing or unparseable result file as a failure whatever the exit code, and a non-zero exit code as a failure whatever the file says.
2. **One entry file, `.FCMacro`, run by full path.** It sets `sys.dont_write_bytecode = True`, puts its own folder first on `sys.path`, reads `CRAFTER_JOB`, runs the job script with `runpy`, catches every exception including `SystemExit`, always writes the result file, and ends with `sys.exit(0)` or `sys.exit(1)`. This avoids the module-name shadowing that disabled `build.py` and leaves no `__pycache__`. Tested in `spikes/s1-bridge-on-macos/probes/entry_pattern/`: both a passing and a failing job reported correctly, no `__pycache__`. Helper modules get a `crafter_` prefix so nothing on FreeCAD's `sys.path` shadows them. Drop `PYTHONDONTWRITEBYTECODE` from P0.4.
3. **Command line: the entry file path, nothing else.** No other argument, no option. stdin on `/dev/null` (Node: `stdio: ['ignore', …]`), so a lost script argument cannot leave a console waiting.
4. **Settings: a new, empty `FREECAD_USER_HOME` per job**, inside the job's temporary folder, deleted afterwards. The owner's settings are never read or written. It costs nothing measurable, keeps results independent of the owner's preferences, stops every job from rewriting the owner's `user.cfg` and archiving crash reports, and makes cleanup after a kill one folder delete. The cost: a preference that legitimately affects output is ignored, so anything that matters (tessellation tolerance, export options) must be set by the job script explicitly. Written into guidelines 7.2.
5. **Timeout:** SIGTERM to the process group was enough here; keep SIGKILL as the fallback. Spawn detached so the group can be signalled.
6. **Version gate:** `freecadcmd --version` before the first job, or `App.Version()[0:2]` in the result header; compare `"26.3"` with settings.
7. **Diagnostics:** capture stdout and stderr to the job's log file for a person to read. `--log-file` is available if more is needed, but it is an extra argument; prefer not to use it unless a failure needs it.
8. **GLB (P0.6):** tessellate every part before export, and assert that the export has one mesh node per part. Before setting part labels to `CrafterId`, first give every object in the working copy a unique neutral label, then set the part labels, then check `Label == CrafterId` for every part and fail the job if not. The viewer must convert metres to millimetres (or scale the scene) and treat Y as up; it looks parts up by node name, not by order; picking walks from the hit `Mesh` up to the named node. The GLB route works, so the fallback writer is not needed on this evidence.
9. **Write jobs (later):** save with `saveAs()` to a new temporary path, which leaves no `.FCBak`, rather than `save()` in place.

**Documents outside this change that are now untrue** (left to the main session, which owns them): guidelines section 3 ("only the hex pendant check has been repeated"); roadmap V0 section 2.1, the P0.2 and P0.4 task text and the first risk; the build commands in both fixture READMEs, which cannot be corrected without changing `fixtures/` (rename the generators, or document running them under another name); `CLAUDE.md` current state.

A machine-readable shape for the FreeCAD settings is in `settings.example.json` at the repository root.
