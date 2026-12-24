# Pinwheel lamp fixture

A small standing-lamp model: a stone base, four oak planks in a pinwheel, a frosted globe. Six parts, one `Params` spreadsheet.

**No part has a `CrafterId`.** Use this file to test the "unlinked geometry" path in `docs/guidelines.md` section 7.4: Crafter should list six unlinked solids and stamp them only after confirmation.

| File | What it is |
| --- | --- |
| `pinwheel_lamp_test.FCStd` | The model, FreeCAD 1.1.3 |
| `lamp.step` | STEP export of the same model |
| `lamp.glb` | GLB export. Node names are the object labels ("Oak plank 1"), which is how FreeCAD names them. |
| `generator/` | `build.py` (headless) and `gui.py` (needs the interface) |

Dimensions are placeholders. The build script changes plank length 1400 → 1200 → 1400 mm and prints a validity line for each.
