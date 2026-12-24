# Twist floor lamp fixture

A floor lamp of two walnut blades that wind round each other like a two-strand helix, standing in a round black steel base, with LED neon flex along the inner face of each blade. Built from a reference photo the owner supplied, as a test fixture for twisted, lofted parts. Built 24 December 2026 with FreeCAD 26.3.0, headless, on macOS.

| File | What it is |
| --- | --- |
| `twist_floor_lamp_test.FCStd` | The model. Never rebuild it in place: a test pins its SHA-256 |
| `twist_floor_lamp_test.expected.json` | What `import` must report. Written by the generator (below says which numbers are worked out and which are pinned) |
| `generator/twist_lamp_build.py` | Builds the model headless, changes parameters and back with checks after each recompute; `build.log` ends with `OK` |
| `preview.png` | Four wireframe views of the parts (front, side, top, isometric), for humans. Drawn once on 24 December 2026 by a throwaway script (every part's edges, discretised headless and projected); the script is not in the repository, so the picture is not rebuilt with the model |

## What is inside

12 parts, each one PartDesign Body carrying `CrafterId` and the four hint properties, declared as in `hex_build.py`. The second side of the lamp is the first turned 180° about Z: its bodies have their own features, identical to side 1's, and a body `Placement` turned 180° about Z. No link, clone, mirror, array or compound.

| ID | Body | Label | Layer | Material | Kind | Finished size (mm, from `import`) |
| --- | --- | --- | --- | --- | --- | --- |
| P-001 | `Base` | Base | stone | Steel S235, powder-coated black | made | 45 × 300 × 300 |
| P-002 | `Blade1` | Blade 1 (left at the foot) | wood | Walnut, European | made | 84.980 × 114.972 × 1640.757 |
| P-003 | `Blade2` | Blade 2 (right at the foot) | wood | Walnut, European | made | 84.980 × 114.972 × 1640.757 |
| P-004 | `Insert1` | Threaded insert 1 | base | Steel threaded insert for wood, M8 | bought | 12 × 12 × 20 |
| P-005 | `Insert2` | Threaded insert 2 | base | Steel threaded insert for wood, M8 | bought | 12 × 12 × 20 |
| P-006 | `LedStrip1` | LED neon flex 1 | electrical | LED neon flex 6 x 12 mm, 24 V, 2700 K, opal | bought | 26.813 × 59.053 × 1471.846 |
| P-007 | `LedStrip2` | LED neon flex 2 | electrical | LED neon flex 6 x 12 mm, 24 V, 2700 K, opal | bought | 26.813 × 59.053 × 1471.846 |
| P-008 | `Driver` | LED driver | electrical | 24 V constant-voltage LED driver, 30 W | bought | 22 × 40 × 120 |
| P-009 | `MainsCable` | Mains cable | electrical | 2-core mains cable 0.75 mm2, black, with plug | bought | 6 × 6 × 190 |
| P-010 | `Bolt1` | Fixing bolt 1 | base | Socket cap screw M8 x 25, steel, black | bought | 13 × 13 × 33 |
| P-011 | `Bolt2` | Fixing bolt 2 | base | Socket cap screw M8 x 25, steel, black | bought | 13 × 13 × 33 |
| P-012 | `CoverPlate` | Cover plate | stone | Steel sheet 3 mm, powder-coated black | made | 3 × 270 × 270 |

Only `Walnut, European` is a seeded material; the others are plain descriptions and import as unmapped.

**How it goes together.** Each blade ends at the foot in a straight tenon (`blade_w_foot` × `blade_thk_foot`, `socket_depth` long) that sits in a socket of the same size in the base, glued and pulled down by an M8 bolt from the wiring cavity underneath into a threaded insert in the tenon's end grain. The neon flex lies in a groove along the middle of each blade's inner face (the face towards the other blade), lit face flush, `groove_clear` clear on each side and behind; the groove runs on down through the tenon, and a lead hole in each socket floor takes the lead into the cavity. The driver sits in a deeper pocket at the back of the underside, standing on the cover plate. The mains cable runs from the driver's end through the cavity and leaves through a hole in the rim. A 3 mm steel cover plate closes the cavity, flush in a rebate.

**Parameters.** 55, each an aliased cell of `Params` with a comment in column C; estimates from the photo unless derived.

| Alias | Value | What it sets |
| --- | --- | --- |
| `lamp_height` | 1650 mm | Overall height: floor to the blade tips |
| `base_d`, `base_thk` | 300 mm, 45 mm | Base diameter and thickness |
| `twist` | 150° | Turn of each blade about the lamp axis, foot to tip, anticlockwise seen from above; over 90° so the blades cross |
| `r_foot`, `r_cross`, `r_top` | 50, 75, 100 mm | Lamp axis to the centre of a blade's section at the foot, at the crossing, at the tip |
| `blade_w_foot`, `blade_w_top` | 75, 40 mm | Blade width at foot and tip (linear taper) |
| `blade_thk_foot`, `blade_thk_top` | 24, 20 mm | Blade thickness at foot and tip (linear taper) |
| `face_angle` | 10° | Wide face turned from the tangent of its circle; 0 faces the axis, positive turns the leading edge inwards |
| `socket_depth` | 25 mm | Tenon length and socket depth |
| `strip_w`, `strip_h` | 6, 12 mm | Neon flex section: lit face width, depth |
| `groove_clear` | 0.5 mm | Clearance round the neon flex in its groove |
| `led_foot_gap`, `led_tip_gap` | 60, 80 mm | Base top to the lower end of the neon flex; its upper end (and the groove's) to the tip |
| `lead_hole_d` | 6 mm | LED lead hole, socket floor to cavity |
| `cover_d`, `cover_thk` | 270, 3 mm | Cover plate and its rebate |
| `cavity_d`, `cavity_h` | 250, 10 mm | Wiring cavity above the cover plate |
| `driver_l`, `driver_w`, `driver_h` | 120, 40, 22 mm | Driver |
| `driver_y`, `driver_clear`, `pocket_depth` | 75, 3, 30 mm | Driver position behind the axis, pocket clearance, pocket depth from the underside |
| `feed_d`, `feed_hole_d`, `feed_out` | 6, 8, 100 mm | Mains cable, its hole in the rim, the length modelled beyond the rim |
| `feed_len` | 2500 mm | Mains cable length to buy; no geometry reads it |
| `bolt_d`, `bolt_len`, `bolt_head_d`, `bolt_head_h`, `bolt_hole_d` | 8, 25, 13, 8, 9 mm | Fixing bolt and its clearance hole |
| `bolt_offset` | 17.5 mm | Bolt position along the tenon's wide face, from its centre |
| `insert_od`, `insert_len` | 12, 20 mm | Threaded insert and its hole in the tenon |
| `blade_h` | = 1605 mm | Derived: blade height above the base |
| `cross_f`, `cross_z` | = 0.6, = 1008 mm | Derived: where the blades cross seen from the front (`90 deg / twist` of the blade height), as a fraction and as a height |
| `rq_c`, `rq_b` | = 20.833, = 29.167 mm | Derived: coefficients of the radius curve `r(f) = r_foot + rq_b f + rq_c f²` through the three radii |
| `groove_w`, `groove_depth` | = 7, = 12.5 mm | Derived: LED groove |
| `web_thk` | = 7 mm | Derived: steel between the cavity and a socket floor |
| `led_f0`, `led_f1` | = 0.0374, = 0.9502 | Derived: fractions of the blade height where the neon flex starts and ends |
| `blade_r_mean`, `blade_len` | = 71.528, = 1640.887 mm | Derived: mean radius of a blade's centre line; developed length of a blade, tenon included |
| `led_r_mean`, `led_len` | = 65.997, = 1473.464 mm | Derived: mean distance of the neon flex's centre line from the axis; developed length of one neon flex |

## Modelling choices

- **PartDesign, one Body per piece.** The guide's recommended way, and it makes the 180° symmetry exact: both sides' bodies hold the same features with the same expressions, and side 2's body is turned by its `Placement`. Probed first on 26.3 headless: a `PartDesign::AdditiveLoft` and a `Part::Loft` through the same 11 turning, tapering sketch sections both gave one valid solid with the same volume (to 4 × 10⁻⁷ mm³), and both stayed valid after changing the twist from 150° to 230° and the width from 70 to 90 mm and back. PartDesign was chosen for the exact symmetry and the guide.
- **A blade** is an additive loft through 13 horizontal rectangular sections (sketches on the body's own XY plane), each sized, placed and turned by expressions at the fraction `f = i/12` of the blade height: centre at `r(f)` and angle `180° + twist·f` about the axis, rectangle turned to `angle + 90° + face_angle`, width and thickness tapered linearly. Then a pad of the first section downwards (the straight tenon), a pocket through the tenon and a subtractive loft above it (the groove; cutter sections twice `groove_depth` deep, centred on the inner face, through 13 sections up to `led_f1`), and the insert hole. Sections are horizontal, not square to the blade; the blade leans at most a few degrees, so the true thickness is within about 1 % of the nominal one.
- **A neon flex** is an additive loft through 13 sections of `strip_w` × `strip_h`, from `led_f0` to `led_f1`, following the same formulas. The groove and the strip use different section heights, so the strip is kept `groove_clear` off the groove's walls and floor rather than touching them: the two lofts' interpolation never meets, and nothing overlaps (largest common volume of any pair of parts: 0).
- **The base** is a disc with two sockets (the same rectangles as the tenons, from the same parameters), two bolt holes, two lead holes, the cover rebate, the wiring cavity, the driver pocket and the cable hole, all pockets. The bought parts are plain cylinders and boxes.
- **Developed lengths.** `blade_len = socket_depth + sqrt(blade_h² + (twist·blade_r_mean)²)` (`twist` in radians) and `led_len = (led_f1 − led_f0)·sqrt(blade_h² + (twist·led_r_mean)²)`: a helix of the mean radius. `blade_r_mean` is the exact mean of `r(f)` over the blade; `led_r_mean` uses the exact mean of `r(f)` over the strip's range and the strip centre's offset from the blade centre at the mean thickness, turned by `face_angle`. It neglects the radius changing along the height, so it reads short. Checked in every build state against the analytic path sampled at 4000 points and against the lofts' long edges: as designed, `blade_len` 1640.887 against 1642.144 sampled (−0.08 %; the mean of the loft's four corner edges is 1644.291, the outer corners being longer); `led_len` 1473.464 against 1474.711 sampled and 1474.797 for the mean of the strip's four long edges (−0.09 %). In the two variations the gap stayed under 0.1 %. The build fails if it exceeds 0.5 %.
- **Visibility**: bodies and their Tip shown, everything else hidden, set with FreeCAD's `Visibility` flag as in `starter_build.py`.

## What `import` reports

12 parts, no problems; no unlinked solid, no unsupported object, no convention finding, `staleObjectNames` empty, 55 parameters; `helperCount` 132 (the 104 sketches and 28 features inside the bodies). Each pair of sides has the same shape fingerprint: both blades `v1:132dfb3da3e60d0c`, both strips `v1:c3d7d490388ee219`, and the same for the inserts and the bolts. Import wall time about 0.9 s.

Blank fill (volume ÷ finished-size box): blades 0.122, LED strips 0.045, the rest 0.42 to 1. So Crafter takes a strip's cut length from a parameter (`led_len`), and a blade's from its box: 1640.757 mm long, 0.13 mm from `blade_len`, in an 85 × 115 mm section (the blank to carve it from, much bigger than a laminated blade's own section).

The expected-result file: the inserts, bolts, driver, mains cable and cover plate are worked out from the parameters (finished size, box, volume), and the generator checks them against FreeCAD's measure (largest difference 2 × 10⁻¹¹). The base's finished size and box are worked out; its volume is a pin. The blades' and strips' boxes and volumes are pins, measured by the generator with `Shape.optimalBoundingBox(False, False)` and `Shape.Volume`; their finished sizes are `"*"`, because they come from the bridge's own search, which FreeCAD's API does not reproduce.

## What it is good for testing

- Lofted, twisted, tapered parts: finished size along a part with no planar side faces (`principal-axes`), and a flexible part whose box is not its size (blank fill 0.045).
- Two parts that are the same shape turned 180° without any repeat object: equal shape fingerprints, different placement fingerprints.
- Derived parameters with no unit (`cross_f`, `led_f0`, `led_f1`) and angles (`twist`, `face_angle`) in the parameter list.
- A parameter change that moves and reshapes a lofted part: the generator changes `twist` 150° → 200° with `r_top` 100 → 70 mm, then `lamp_height` 1650 → 1400 mm with `blade_w_foot` 75 → 60 mm, `face_angle` 10° → 30°, `r_cross` 75 → 55 mm, then back; after each recompute nothing is in error, every part is one valid solid, no pair overlaps, the blades stay at least 62 mm apart, and the base still sits at Z = 0 with the tips at `lamp_height`.
- More PartDesign bodies in one file (12) and helpers (132) than the other fixtures.

## Limits

- **Dimensions are estimates from the photo**, scaled from the base taken as 300 mm across. Compared by measuring the model's horizontal slices seen from the front against the photo: 138 mm across at the base top (photo about 135), 160 mm across with a 34 mm gap between the blades at 400 mm (photo about 160 and 27), crossing at 1008 mm (photo about 1030), 196 mm across at the tips (photo about 195). This is a fixture, not a design for sale, and not a copy of anyone's drawings: the geometry comes from the formulas above.
- **Differs from the photo**: the blades have square edges and flat, horizontal tips (the photo's are rounded and cut at a slant); the radius follows one quadratic curve through three radii, fitted to an orthographic front view while the photo is in perspective; the photo does not show how the light is made, and neon flex in a groove is a judgement; nothing under the base is visible, so the cavity, driver pocket, cover plate, bolts and inserts are a judgement of what a maker needs.
- **Not modelled**: the lead wires from the strips to the driver, the cover plate's four screws and their tapped holes, felt pads, a switch, the strain relief, glue, and the mains cable beyond `feed_out` (`feed_len` gives the length to buy; the part's own size is the 190 mm stub).
- **Ranges.** `twist` must stay above 90° (`cross_f` must lie between 0 and 1). A low `r_cross` makes the radius curve dip below `r_foot` near the foot; with `twist` 100° the blades come within 10 mm. Tried once on the built model and not kept in the build: `twist` 100°, 250°, 300°, 360°; `face_angle` −30° and 45°; `r_foot` 35 mm; `blade_thk_top` 15 mm; `lamp_height` 1900 mm with `r_top` 130 mm — every part stayed one valid solid with no overlap. 13 sections were not tried beyond 360° of twist.
- **Not checked in FreeCAD's interface**: whether it follows the `Visibility` flags of a file saved headless (no `GuiDocument.xml`), and how the lofts look shaded. Only `freecadcmd` was run.
- Whether neon flex of this section takes this twist and curve, and whether a 75 mm walnut blade can be bent-laminated to it, were not checked with a supplier or a maker.

## Rebuilding

```
FREECAD_USER_HOME="$(mktemp -d)" CRAFTER_FIXTURE_OUT=/absolute/scratch/folder \
  /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/twist_lamp_build.py
# build.log in the scratch folder must end with OK
```

About 13 s. FreeCAD imports the script as a module and writes `generator/__pycache__/` before the script's first line runs; delete it. A rebuild gives the same geometry and a byte-different file; do not replace the committed file unless the model changes, and then update its hash in `packages/bridge/src/testing/fixtures.ts`.
