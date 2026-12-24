# Hex pendant fixture

The reference model for bridge tests and for demos. A hexagonal ring pendant with five-finger joints at all six corners, a canopy, three suspension cables, LED parts and a driver placeholder.

| File | What it is |
| --- | --- |
| `hex_pendant_test.FCStd` | The model. Built with FreeCAD 1.1.3. |
| `hex_pendant_test.parts.json` | The expected result: 28 parts with ID, layer, kind, size and volume. Tests compare against it. |
| `preview.png` | Four views, for humans. |
| `generator/` | The scripts that built the model. |

## What is inside the model

- **87 objects: 28 parts, 55 helper shapes, 3 groups, 1 spreadsheet.** A part is an object with a `CrafterId` property (`P-001` to `P-028`). Everything else must be ignored by Crafter.
- Each part also carries `CrafterLayer` (`wood`, `electrical`, `base`), `CrafterMaterial`, `CrafterKind` (`part` or `placeholder`) and `CrafterNote`. Per `docs/guidelines.md` section 4 these are import hints, not truth.
- `Params` spreadsheet: every dimension is an alias there, and all geometry reads it through expressions (548 of them).
- Five of the six ring segments are identical. Segment 1 (`P-001`) has a cable entry hole.
- `P-021` is the driver placeholder.

## Things this fixture is good for testing

- Filtering parts from helpers.
- Identical-part grouping (segments 2 to 6).
- Finished size along the part: a segment's axis-aligned box is 271.4 × 410.0 × 45 mm, its blank is 473.4 × 60 × 45 mm (spike S2).
- Parameter change and recompute: `ring_af` 520 to 1200 mm stays valid with no overlaps.
- Layers, and one placeholder.

## Limits

- The dimensions are guesses from a photo (700 mm across flats, 60 × 45 mm section, 600 mm drop). It is not a design.
- The joint is geometrically exact; whether a 120 degree finger joint is practical to cut was not judged.
- No TechDraw pages, no real electrical data.
- Saved by FreeCAD 1.1.3 on Linux. Opened headless, not saved, with FreeCAD 26.3.0 on macOS.

## Running the scripts

```
# check the model (headless); verify.log must end with PASS
CRAFTER_FIXTURE=/absolute/path/hex_pendant_test.FCStd freecadcmd generator/verify.py

# rebuild from nothing
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder freecadcmd generator/hex_build.py   # build.log ends "ALL OK True parts 28"
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder freecad generator/gui.py        # needs the interface; on Linux without a screen prefix xvfb-run -a
```

A rebuild gives the same geometry and IDs but a byte-different file. Do not replace the committed fixture unless the model itself changes; if it does, rerun `verify.py` with `CRAFTER_WRITE_MANIFEST=1` and commit both files together.

All three paths were run on 24 December 2026 with FreeCAD 1.1.3 on Linux: the committed file passes, a rebuilt file passes against the same `.parts.json`, and a deliberately wrong `.parts.json` fails.

On macOS with FreeCAD 26.3.0 (spike S1, same day): `verify.py` passes on the committed file and on a file rebuilt by the build script. `gui.py` and `shots.py` were not run there; they open the FreeCAD interface. `freecadcmd` is not on the PATH on macOS; the full path is in `docs/environment.md`.

The build script was called `build.py` until 24 December 2026. FreeCAD 26.3 imports a script by its file name, and a bundled package called `build` took its place, so the script did nothing and still exited 0. Keep generator file names clear of Python module names.
