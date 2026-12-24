# PartDesign bodies fixture

A small desk lamp modelled the way most FreeCAD tutorials teach: one PartDesign Body per piece, each made from sketches, pads and pockets, every dimension driven from the `Params` sheet by expressions. Roadmap V1.5. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `partdesign_bodies_test.FCStd` | The model |
| `partdesign_bodies_test.expected.json` | What `import` must report, worked out from the generator's parameters (not copied from an import run) |
| `generator/bodies_build.py` | Builds the model headless; `build.log` ends with `OK` |

## What is inside

| Body | Label | `CrafterId` | What it tests |
| --- | --- | --- | --- |
| `BaseBody` | Base plate | P-001 | The ID on the body, as Crafter's `stamp` puts it. Pad, a cable hole, a screw hole repeated by a `LinearPattern` (one solid: a pattern of holes is fine) |
| `PostBody` | Post | none | Placed by the body's `Placement`, driven by `post_x` and `base_thickness`. A datum plane at its top, and a cable channel pocketed from it |
| `CapBody` | Cap | none | Its sketch is attached to a face of `PostBody`: a reference across bodies |
| `ArmBody` | Arm | none | Its `Placement` is turned 30° about Z, so its finished size must be measured along the arm |

14 parameters, each with an alias and a comment in column C. 55 objects: 4 bodies, 4 origins with their 28 planes, axes and points, 8 sketches, 9 features (pads, pockets, the pattern), 1 datum plane, 1 sheet.

## What `import` reports, and why

- **Parts:** `BaseBody` as P-001, type `PartDesign::Body`, 24 × 140 × 240 mm. The ID is read from the body, and the shape is the body's: it includes every feature up to the body's Tip and the body's `Placement`.
- **Unlinked solids:** `ArmBody` (20 × 30 × 180 mm), `CapBody` (10 × 50 × 50 mm), `PostBody` (40 × 40 × 300 mm). Each body is listed once. None of its sketches, pads, pockets, pattern, datum plane, origin planes or axes is listed.
- **`helperCount` 18:** the 8 sketches, 9 features and 1 datum plane. Origin planes and axes are not shape objects and are not counted. `helperCount` keeps its old meaning (shape objects without an ID that are not unlinked), so in a PartDesign model it counts the history inside the bodies.
- **No unsupported objects, no convention findings.**
- **Moving a body through a parameter** (`post_x` 60 → 80 mm, made in the test with `crafter_test_variant.py`): `PostBody`, the cap attached to it and the arm placed on it all move 20 mm and keep their shape fingerprint; the base's cable hole follows `post_x`, and the base keeps its shape fingerprint too while its placement fingerprint changes (bridge README, fingerprints).

Before roadmap V1.5 the import found P-001 and **no unlinked solid**, with 21 helpers: every body without an ID was dropped without a word. A PartDesign feature points back at its body through the hidden property `_Body`, and the old rule counted that as the body being used by another object.

## Rebuilding

```
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/bodies_build.py
```

Run it with `FREECAD_USER_HOME` pointing at an empty folder, so the owner's FreeCAD settings are not rewritten (`docs/environment.md`). The generator also changes `post_height` 300 → 360 → 300 mm and logs each body's box. A rebuild gives the same geometry and a byte-different file (dates and identifiers inside); do not replace the committed file unless the model changes, and then update the hash in `packages/bridge/src/beginner-fixtures.test.ts`.

## Limits

- Built headless. The file holds no `GuiDocument.xml`, so FreeCAD's interface has no saved view settings for it. `Document.xml` stores FreeCAD's own `Visibility` flag: true for the bodies, the sketches, the origin planes and each body's last feature, false for earlier features. Whether the interface follows that flag on opening, or shows everything hidden as FreeCAD 1.1.3 did for the older fixtures (handover section 5), was not checked: no interface was run.
- The dimensions are invented.
