# Starter model

The model to copy when starting a real design. A table lamp stand of three pieces, modelled the way `docs/modelling-guide.md` teaches: one PartDesign Body per piece, every dimension in the `Params` sheet. Roadmap V1.6. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `starter_lamp.FCStd` | The model. Copy it; never edit it here (a test checks its hash) |
| `show_parts.FCMacro` | Shows the three pieces and hides their construction, once, from FreeCAD's Macro menu. Not run in FreeCAD (below) |
| `starter_lamp.expected.json` | What `import` must report, worked out from the parameters |
| `generator/starter_build.py` | Builds the model headless; changes two parameters and back, checking for overlaps; `build.log` ends with `OK` |

## What is inside

| Body | Label | Made from | Placed at |
| --- | --- | --- | --- |
| `Base` | Base | `BaseSketch` (square, `base_size`), `BasePad` (`base_thickness`), `BaseHoleSketch` (circle, `cable_hole_d`), `BaseCableHole` (pocket, through all, both ways) | the origin |
| `Upright` | Upright | the same four steps: `post_size`, `post_height` | z = `base_thickness` |
| `CrossArm` | Cross arm | the same four steps: `arm_length` × `post_size`, `arm_thickness` | z = `base_thickness + post_height` |

| Alias | Value | Comment (column C) |
| --- | --- | --- |
| `base_size` | 200 mm | Base: length and width, square |
| `base_thickness` | 30 mm | Base: thickness |
| `post_size` | 40 mm | Upright: square section; also the cross arm's width |
| `post_height` | 300 mm | Upright: height, standing on the base |
| `arm_length` | 180 mm | Cross arm: length, centred on the upright |
| `arm_thickness` | 20 mm | Cross arm: thickness |
| `cable_hole_d` | 8 mm | Cable hole through base, upright and cross arm: diameter |

Every sketch is drawn on its Body's own XY plane and centred on its origin; every size constraint is named after the parameter it reads (`base_size_x`, `post_height` is a pad length). Millimetres, Z up, the base's underside at Z = 0. No piece has a `CrafterId`.

## What `import` reports

Three unlinked solids, `Base` (30 × 200 × 200 mm), `CrossArm` (20 × 40 × 180 mm), `Upright` (40 × 40 × 300 mm); no part; `helperCount` 12 (four steps per body); no unsupported object; no convention finding. Tested in `packages/bridge/src/beginner-fixtures.test.ts`, which also checks two imports give byte-identical output and the file is unchanged.

## Opening it in FreeCAD: not verified

The file was built without FreeCAD's interface, so it holds no `GuiDocument.xml`, the part of a `.FCStd` where the interface keeps what is shown, colours and the camera. The generator sets FreeCAD's own `Visibility` flag (stored in `Document.xml`) to show the three Bodies and their last step and hide everything else. Whether the interface follows that flag when it opens a file with no view settings was **not checked**: no interface was run. The older fixtures, built the same way with FreeCAD 1.1.3, opened with everything hidden (handover section 5).

If the model opens hidden, or with sketches and planes showing, either:

- run `show_parts.FCMacro` once: Macro → Macros…, choose the folder holding it, select it, Execute (FreeCAD documentation, `Std_DlgMacroExecute`); or
- select the three Bodies in the tree view and press Space (`Std_ToggleVisibility`).

Then save. The macro hides everything, shows each Body and its Tip, turns the view isometric and fits it. It touches only what is shown. It was written from FreeCAD's Python interface as documented and checked only for Python syntax; it has not been run in FreeCAD.

## Rebuilding

```
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/starter_build.py
```

With `FREECAD_USER_HOME` pointing at an empty folder. A rebuild is byte-different; update the hash in `packages/bridge/src/beginner-fixtures.test.ts` if the committed file is replaced.
