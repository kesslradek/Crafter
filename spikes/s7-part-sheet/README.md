# Spike S7: scripts to repeat it

Code kept so spike S7 can be run again, written 25 December 2026. The result and its consequences are in `docs/spikes/S7-part-sheet-from-geometry.md`; the sheets it draws are in `docs/spikes/S7-part-sheets/`. Spike code, not product code: nothing here is imported by the application.

| File | Runs in | What it does |
| --- | --- | --- |
| `repeat.sh` | `sh`, from the repository root | Copies the fixtures into a new scratch folder, runs everything below on seven parts, prints the TechDraw probe and the report tables, checks the fixture hashes. `--render` also draws each SVG to a PNG |
| `s7_extract.FCMacro` | `freecadcmd` | One part, from its `CrafterId`: its own frame (the bridge's `crafter_size.py`, imported by path, not changed), the reference faces by rule, the part moved into the sheet frame and saved as BREP, the face census, the test "prismatic along an axis", the cuts and holes that turn the blank into the part, and five views with hidden lines from `TechDraw.projectEx`. Writes one JSON file |
| `s7_sheet.py` | any Python 3 | Draws one A4 landscape SVG from that JSON: views, ordinate dimensions, marks, the cut and hole table, the title block |
| `s7_rebuild.FCMacro` | `freecadcmd` | Reads the printed text of the SVG (title block and table) and nothing else, builds blank minus cuts minus holes, and compares it with the part: volume, symmetric difference, and for each face of the part whether it lies on a surface of the rebuilt solid. Also rebuilds from the unrounded data, to separate rounding from omissions |
| `s7_techdraw_probe.FCMacro` | `freecadcmd` | Question 8 (spike S3): makes a TechDraw page, view and dimension headless and tries every export the console offers |
| `s7_report.py` | any Python 3 | Prints the census, reference and rebuild tables as Markdown |
| `s7_render.py` | any Python 3 | SVG to PNG with the installed Google Chrome, headless, with a throwaway profile and a 60 s limit |

Run from the repository root, headless only:

```
spikes/s7-part-sheet/repeat.sh            # under a minute
spikes/s7-part-sheet/repeat.sh --render   # also PNGs, in the scratch folder it prints
```

The FreeCAD scripts are `.FCMacro` files, so `freecadcmd` runs them as `__main__` and no bundled module can shadow them (spike S1). Every run gets an empty `FREECAD_USER_HOME` and a hard timeout through `spikes/s1-bridge-on-macos/run_fc.py`. Input goes through environment variables naming a JSON job file. Nothing under `fixtures/` is opened in place.
