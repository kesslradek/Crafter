# Wave shelf fixture

A slatted "parametric wave" wall shelf, 1600 mm long and 444 mm high: 67 plywood slats, each a different flat profile, hung on three wall rails. Built from a reference photo the owner supplied (a rendering on a concrete wall, a dimensioned front elevation, and a sheet of numbered flat pieces). The first fixture with more than 28 parts, and with dozens of pieces of one thickness that are all different. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `wave_shelf_test.FCStd` | The model. Never rebuilt in place: a rebuild is byte-different |
| `wave_shelf_test.expected.json` | What `import` must report, written by the generator from the parameters as FreeCAD evaluated them (below) |
| `generator/wave_shelf_build.py` | Builds the model from nothing, changes four parameters and back with checks after each recompute, writes the expected-result file; `build.log` ends with `OK` |
| `preview.png` | Four wireframe views of the parts (front, side, top, isometric), for humans. Drawn once on 24 December 2026 by a throwaway script (every part's edges, discretised headless and projected); the script is not in the repository, so the picture is not rebuilt with the model |

## What is inside

**79 parts, 153 helper shapes, 1 sheet: 233 objects, 2,471 expressions.** Millimetres, Z up. The wall is the plane Y = 0 and the shelf projects towards −Y; X runs along the wall from the left end at X = 0. The upper shelf surface is the highest point, at Z = 0, and everything hangs below it (the import's Z = 0 check accepts a highest point at zero). The wall screws reach 32 mm past Y = 0, into the wall.

| ID | Label | Object | Layer | Material | Kind | Finished size, mm |
| --- | --- | --- | --- | --- | --- | --- |
| P-001 to P-067 | Slat 1 to Slat 67 | `Slat01` to `Slat67`, `Part::Cut` | wood | Birch plywood, 12 mm | made | 12 × height × depth, each different (table below) |
| P-068 | Lower rail | `RailLower`, `Part::Cut` | wood | Beech, European | made | 18 × 30 × 565.394 |
| P-069 | Middle rail | `RailMiddle`, `Part::Cut` | wood | Beech, European | made | 18 × 30 × 348.848 |
| P-070 | Upper rail | `RailUpper`, `Part::Cut` | wood | Beech, European | made | 18 × 30 × 950.364 |
| P-071 to P-073 | Wall screw, lower rail 1 to 3 | `ScrewLower1` to `3`, `Part::Cylinder` | base | Wood screw, countersunk, 4.5 x 50 mm, zinc-plated steel | bought | 4.5 × 4.5 × 50 |
| P-074, P-075 | Wall screw, middle rail 1, 2 | `ScrewMiddle1`, `2` | base | the same | bought | 4.5 × 4.5 × 50 |
| P-076 to P-079 | Wall screw, upper rail 1 to 4 | `ScrewUpper1` to `4` | base | the same | bought | 4.5 × 4.5 × 50 |

`Birch plywood, 12 mm` and the screw are not in the seeded material list, so the import reports them as unmapped; that is expected. Every part carries the five `Crafter` properties, declared as `hex_build.py` declares them, with a note: each slat's note names the rail or rails it hangs on, each rail's the slats it carries, each screw's the gap it sits in.

**How it hangs.** Each rail is a planed beech batten, 18 mm from the wall and 30 mm high, screwed to the wall. Every slat has a notch 18 × 30 mm cut into its back edge where it meets a rail, hooks over the rail and is glued to it; its back edge stands against the wall. The lower rail carries slats 1 to 24, its top 15 mm below the lower shelf surface. The middle rail carries slats 25 to 39, its top at Z = −150 mm, under the ramp and the first belly. The upper rail carries slats 28 to 67, its top 15 mm below the upper shelf surface. Slats 28 to 39 hang on two rails. The photo shows no fixing; this is the construction chosen for the fixture (modelling choices, below). The screws sit in the gaps between slats (3, 2 and 4 per rail), through 5 mm clearance holes in the rails, so they can be driven after the rails are up and before or after the slats are hung. Wall plugs are not modelled.

### The slats

Every slat's profile is computed from `Params` by expressions; none of its numbers is typed in. Seen from the side, a slat is:

- a flat **top edge**: the shelf surface, at `SlatTop`;
- a straight **back edge** against the wall, `SlatHeight` long;
- a short vertical **front edge**, `slat_lip` high, `SlatDepth` from the wall;
- a **quarter ellipse** from the bottom of the front edge down and back to the foot of the back edge, drawn as 12 straight segments;
- the **notch** for each rail it meets, at the back edge.

For any positive sizes this is a convex outline plus notches, so it cannot self-intersect. The design values of slat *n*, with *x* the slat's centre along the wall (`SlatX` = `pitch × (n − 1) + slat_t / 2`):

- **Top**, the two shelf levels and the S-shaped ramp: `r = clamp((x − ramp_start) / ramp_width, 0, 1) ^ ramp_skew` (`SlatRamp`), `s = r² (3 − 2r)` (`SlatRise`, a smooth step), `SlatTop = −drop × (1 − s)`. Exactly 0 past the ramp, exactly `−drop` before it.
- **Height at the wall**, the wave in elevation: `SlatHeight = max(slat_min_h, h_low + (h_high − h_low) s + swell + belly 1 + belly 2)`. The swell under the ramp and the first belly are bell curves, `depth × exp(−((x − centre) / width)²)`. The second belly is an asymmetric smooth bump with its peak at `belly2_x`: left of the peak it rises as a bell curve, `belly2_depth × exp(−((x − belly2_x) / belly2_rise)²)`; right of it it fades as `belly2_depth × exp(−(|x − belly2_x| / belly2_fade) ^ belly2_shape)`. Both halves are `belly2_depth` with zero slope at the peak (the fade's slope is zero there because `belly2_shape` is above 1, which the generator checks), so the height and its slope are continuous everywhere.
- **Depth from the wall**: `SlatDepth = shelf_depth`, the same for every slat, so seen from above the front edge is one straight line parallel to the wall. With the depth fixed at 200 mm and the height from 62 to 290 mm, every profile stays a convex outline: the quarter ellipse's two semi-axes (`shelf_depth` and `SlatHeight − slat_lip`) only need to be positive.

Every slat's expressions are the same text; they differ only by the slat's `SlatNumber`. All 67 slats have different shapes (67 distinct shape fingerprints); the nine screws share one.

| Slat | ID | Top, Z mm | Height at the wall, mm | Depth from the wall, mm | Hangs on |
| --- | --- | --- | --- | --- | --- |
| 1 | P-001 | -295.0 | 62.1 | 200.0 | lower |
| 2 | P-002 | -295.0 | 62.9 | 200.0 | lower |
| 3 | P-003 | -295.0 | 63.9 | 200.0 | lower |
| 4 | P-004 | -295.0 | 65.3 | 200.0 | lower |
| 5 | P-005 | -295.0 | 67.1 | 200.0 | lower |
| 6 | P-006 | -295.0 | 69.3 | 200.0 | lower |
| 7 | P-007 | -295.0 | 72.1 | 200.0 | lower |
| 8 | P-008 | -295.0 | 75.4 | 200.0 | lower |
| 9 | P-009 | -295.0 | 79.4 | 200.0 | lower |
| 10 | P-010 | -295.0 | 84.1 | 200.0 | lower |
| 11 | P-011 | -295.0 | 89.5 | 200.0 | lower |
| 12 | P-012 | -295.0 | 95.7 | 200.0 | lower |
| 13 | P-013 | -295.0 | 102.6 | 200.0 | lower |
| 14 | P-014 | -295.0 | 110.0 | 200.0 | lower |
| 15 | P-015 | -295.0 | 118.0 | 200.0 | lower |
| 16 | P-016 | -295.0 | 126.4 | 200.0 | lower |
| 17 | P-017 | -294.9 | 134.9 | 200.0 | lower |
| 18 | P-018 | -294.0 | 143.5 | 200.0 | lower |
| 19 | P-019 | -290.9 | 151.9 | 200.0 | lower |
| 20 | P-020 | -283.6 | 160.1 | 200.0 | lower |
| 21 | P-021 | -269.8 | 168.0 | 200.0 | lower |
| 22 | P-022 | -247.5 | 175.5 | 200.0 | lower |
| 23 | P-023 | -215.3 | 182.6 | 200.0 | lower |
| 24 | P-024 | -173.2 | 189.2 | 200.0 | lower |
| 25 | P-025 | -123.3 | 195.1 | 200.0 | middle |
| 26 | P-026 | -71.0 | 200.2 | 200.0 | middle |
| 27 | P-027 | -25.4 | 204.4 | 200.0 | middle |
| 28 | P-028 | -0.7 | 207.7 | 200.0 | middle, upper |
| 29 | P-029 | 0.0 | 211.4 | 200.0 | middle, upper |
| 30 | P-030 | 0.0 | 219.2 | 200.0 | middle, upper |
| 31 | P-031 | 0.0 | 232.0 | 200.0 | middle, upper |
| 32 | P-032 | 0.0 | 249.2 | 200.0 | middle, upper |
| 33 | P-033 | 0.0 | 267.8 | 200.0 | middle, upper |
| 34 | P-034 | 0.0 | 283.1 | 200.0 | middle, upper |
| 35 | P-035 | 0.0 | 289.5 | 200.0 | middle, upper |
| 36 | P-036 | 0.0 | 283.6 | 200.0 | middle, upper |
| 37 | P-037 | 0.0 | 264.7 | 200.0 | middle, upper |
| 38 | P-038 | 0.0 | 236.0 | 200.0 | middle, upper |
| 39 | P-039 | 0.0 | 203.0 | 200.0 | middle, upper |
| 40 | P-040 | 0.0 | 171.3 | 200.0 | upper |
| 41 | P-041 | 0.0 | 145.6 | 200.0 | upper |
| 42 | P-042 | 0.0 | 129.0 | 200.0 | upper |
| 43 | P-043 | 0.0 | 124.6 | 200.0 | upper |
| 44 | P-044 | 0.0 | 135.1 | 200.0 | upper |
| 45 | P-045 | 0.0 | 161.4 | 200.0 | upper |
| 46 | P-046 | 0.0 | 198.2 | 200.0 | upper |
| 47 | P-047 | 0.0 | 232.5 | 200.0 | upper |
| 48 | P-048 | 0.0 | 248.3 | 200.0 | upper |
| 49 | P-049 | 0.0 | 241.8 | 200.0 | upper |
| 50 | P-050 | 0.0 | 228.0 | 200.0 | upper |
| 51 | P-051 | 0.0 | 211.1 | 200.0 | upper |
| 52 | P-052 | 0.0 | 193.1 | 200.0 | upper |
| 53 | P-053 | 0.0 | 175.4 | 200.0 | upper |
| 54 | P-054 | 0.0 | 158.8 | 200.0 | upper |
| 55 | P-055 | 0.0 | 144.0 | 200.0 | upper |
| 56 | P-056 | 0.0 | 131.2 | 200.0 | upper |
| 57 | P-057 | 0.0 | 120.5 | 200.0 | upper |
| 58 | P-058 | 0.0 | 111.8 | 200.0 | upper |
| 59 | P-059 | 0.0 | 104.8 | 200.0 | upper |
| 60 | P-060 | 0.0 | 99.5 | 200.0 | upper |
| 61 | P-061 | 0.0 | 95.4 | 200.0 | upper |
| 62 | P-062 | 0.0 | 92.3 | 200.0 | upper |
| 63 | P-063 | 0.0 | 90.1 | 200.0 | upper |
| 64 | P-064 | 0.0 | 88.5 | 200.0 | upper |
| 65 | P-065 | 0.0 | 87.4 | 200.0 | upper |
| 66 | P-066 | 0.0 | 86.6 | 200.0 | upper |
| 67 | P-067 | 0.0 | 86.0 | 200.0 | upper |

Slat volume in total 0.0195 m³: 1.63 m² of 12 mm plywood in the finished pieces, 2.06 m² in their bounding rectangles, before nesting on sheets.

### Parameters

37 parameters in `Params`, each with an alias and a comment in column C. Values are estimates from the photo (limits, below).

| Alias | Value | What it sets |
| --- | --- | --- |
| `length` | 1600 mm | Overall length along the wall, outer face of slat 1 to outer face of slat 67 |
| `slat_t` | 12 mm | Slat thickness: the plywood sheet |
| `pitch` | `(length − slat_t) / 66` = 24.061 mm | Derived: slat spacing, face to face; 67 slats, a count fixed when the file was built |
| `gap` | `pitch − slat_t` = 12.061 mm | Derived: clear gap between two slats |
| `drop` | 295 mm | Lower shelf surface below the upper shelf surface (the upper surface is Z = 0) |
| `ramp_start` | 360 mm | Ramp: distance from the left end where the slat tops start to rise from the lower level |
| `ramp_width` | 300 mm | Ramp: length along the wall over which the tops rise to the upper level |
| `ramp_skew` | 2 | Ramp: shape exponent; 1 is a symmetric S, larger rises later and steeper |
| `slat_lip` | 20 mm | Slat front edge: straight vertical height below the shelf surface before the curve |
| `h_low` | 60 mm | Slat height, top to bottom at the wall, under the lower shelf away from the swells |
| `h_high` | 85 mm | Slat height, top to bottom at the wall, under the upper shelf away from the bellies |
| `slat_min_h` | 60 mm | Smallest slat height allowed anywhere; keeps room for a rail notch |
| `swell_depth` | 120 mm | Swell under the ramp: extra slat height at its centre |
| `swell_x` | 590 mm | Swell under the ramp: centre, from the left end |
| `swell_width` | 290 mm | Swell under the ramp: half-width, where the extra height falls to 37 % |
| `belly1_depth` | 145 mm | First belly under the upper shelf: extra slat height at its centre |
| `belly1_x` | 840 mm | First belly: centre, from the left end |
| `belly1_width` | 110 mm | First belly: half-width, where the extra height falls to 37 % |
| `belly2_depth` | 160 mm | Second belly: extra slat height at its peak |
| `belly2_x` | 1140 mm | Second belly: position of its peak, from the left end |
| `belly2_rise` | 80 mm | Second belly: half-width of its rise on the left, where the extra height falls to 37 % |
| `belly2_fade` | 165 mm | Second belly: length of its fade on the right, to 37 % |
| `belly2_shape` | 1.6 | Second belly: fade exponent, above 1 so the peak stays smooth; larger holds its depth longer |
| `shelf_depth` | 200 mm | Shelf depth: how far every slat projects from the wall, the same along the whole length |
| `rail_t` | 18 mm | Rails: thickness from the wall, also the depth of each slat's notch |
| `rail_h` | 30 mm | Rails: height, also the height of each slat's notch |
| `rail_inset` | 15 mm | Upper and lower rails: rail top below the shelf surface it carries |
| `rail_mid_z` | −150 mm | Middle rail: height of its top (Z), under the ramp and the first belly |
| `rail_low_from`, `rail_low_to` | 1, 24 | Lower rail: first and last slat it carries (slat numbers) |
| `rail_mid_from`, `rail_mid_to` | 25, 39 | Middle rail: first and last slat it carries |
| `rail_up_from`, `rail_up_to` | 28, 67 | Upper rail: first and last slat it carries |
| `screw_d` | 4.5 mm | Wall screws: shank diameter |
| `screw_len` | 50 mm | Wall screws: length, head flush with the rail face |
| `screw_hole_d` | 5 mm | Rails: clearance hole for each wall screw |

**Fixed when the file is built**, because an object count cannot be an expression: the number of slats (67), the number of screws per rail (3, 2, 4) and the 12 segments of each slat's curve. Change `length` and the pitch follows; to change the number of slats, change `N_SLATS` in the generator, the divisor in `pitch` and `rail_up_to`, and rebuild. The wave's positions (`ramp_start`, `swell_x`, `belly1_x`, `belly2_x`) are millimetres from the left end, so changing `length` or `slat_t` moves the slats under a wave that stays put. A rail's slat range is a pair of parameters; the screws are spread over the gaps of that range by `round()` in their expressions.

## Modelling choices

- **Part workbench, three objects per slat**, like the hex pendant, not PartDesign. Per slat: `SlatNNProfile`, a `Sketcher::SketchObject` placed by its own `Placement` (X at the slat's face, Z at `SlatTop`), not attached to anything; `SlatNNBlank`, a `Part::Extrusion` of it by `slat_t`; `SlatNN`, a `Part::Cut` of the blank by `NotchCutter`, which carries the `CrafterId`. Why: one shared cutter cuts the right notches into every slat whatever rails it meets, and keeps cutting them correctly when a parameter moves a rail or a slat. In PartDesign each slat would need its own notch sketch and pocket per rail, decided when the file is built, and a cut against another solid needs a binder or a boolean with another body. It is also the lighter build: 3 objects per slat, no origin planes.
- **The slat's design values live on its sketch** as properties in the group `Slat`: `SlatNumber` (the only typed value, an integer), then `SlatX`, `SlatRamp`, `SlatRise`, `SlatTop`, `SlatHeight`, `SlatDepth`, each an expression on `Params` and the sketch's own properties. Select a slat's profile in FreeCAD and the property editor shows its top, height and depth. The sketch's constraints read them (`depth` = `SlatDepth`, `curve3_x` = `SlatDepth * cos(22.5)`, `height` = `-SlatHeight`, …). Expressions referring to a property of the same object, `min`/`max` with `;`, `exp`, `abs`, `round`, the conditional `a ? b : c`, and unitless trigonometry in degrees all work in FreeCAD 26.3 headless (checked before building).
- **Every vertex of a profile is pinned** by a `DistanceX` and a `DistanceY` constraint from the sketch origin (the origin is the slat's top back corner; the top front corner sits on the sketch's horizontal axis, the bottom back corner on its vertical axis). The solver has nothing to choose, so a profile cannot flip or tangle under a parameter change.
- **The notch cutter is a copy of the rails, made from the same parameters**: three boxes (`NotchCutterLower`, `NotchCutterMiddle`, `NotchCutterUpper`) fused into `NotchCutter`. The rails themselves are cut only by their screw holes. So slats and rails touch on the notch faces and do not overlap, as `docs/modelling-guide.md` section 4 asks ("size the recess from the same parameters as the piece").
- **Three rails, not two.** With one rail behind each shelf, the slats at the top of the ramp (25 to 27: tops 123 to 25 mm below the upper surface, bottoms 318 to 230 mm below it) reach neither: their tops are below the upper rail's top, and their bottoms reach past the lower rail's top by 8 mm at most. The middle rail at Z = −150 mm catches them, and runs on under the first belly (slats 28 to 39), where the deepest slats gain a second support. A rail must stay inside every slat it passes: it may not show above a slat's top or below its bottom, which is why each rail's slat range is chosen and checked (below). Threaded rods with spacers were not used: they cannot run straight through both levels, and they would add over a hundred spacers.
- **The curve is 12 straight segments**, not a true ellipse: an arc of ellipse in a sketch needs orientation constraints that flip when the depth and height swap order, and the shape stays valid for any sizes this way. The longest segment is about 35 mm on the tallest slats.
- **Screws** are plain cylinders, without head or thread, in the gaps between slats, 5 mm holes in the rails around 4.5 mm shanks, so no surfaces coincide.
- **The silhouette is checked for smoothness**, on the solids. For every two neighbouring slats the generator measures the step in the bottom edge, and for every three the kink (the change of step, a jump in slope), along the whole length, the ramp included; the top edge may not step at all outside the ramp. The build fails if a bottom step exceeds 2.5 pitches (60 mm at 24 mm pitch: an underside steeper than 68°) or a kink 1.5 pitches (36 mm). The design's steepest flank is the ramp's underside, 47.2 mm between slats 25 and 26 (2.0 pitches; the photo shows about 54 mm there), and its largest kink 24.4 mm at slat 28, where the ramp's top meets the upper level. The first version of this fixture, with an abrupt second belly, had a 156.2 mm step between slats 47 and 48 and a 168.2 mm kink at slat 48; it would fail both limits. With the smooth belly the step there is 15.8 mm, and the steepest step on the belly's rise is 36.8 mm (slats 45 and 46). The limits are in pitches so that they follow `slat_t` and `length`.
- **Two of the owner's decisions overrule the photo**: every slat projects the same `shelf_depth` (the photo's renderings suggest a front edge that varies a little, the first version had a cosine wave in plan), and the second belly is a smooth swell (the photo's elevation shows it starting with a step of about 150 mm from one slat to the next).
- `Visibility` is set by the generator: the 79 parts shown, every helper hidden.

## What `import` reports

From the bridge's real `import` job on a copy of the file, and kept true by `packages/bridge/src/reference-designs.test.ts`, which compares an import with the expected-result file:

- **79 parts**, P-001 to P-079, each one valid solid, no problems. Slats are `Part::Cut`, rails `Part::Cut`, screws `Part::Cylinder`.
- **Finished sizes**: slats 12 × height × depth (sorted ascending), method `planar-faces`; rails 18 × 30 × length; screws 4.5 × 4.5 × 50, method `planar-face-and-principal-axis`. Every `boxFill` (volume over finished-size box) is between 0.778 (slats in the bellies) and 0.997 (rails); none is below 0.1.
- **No unlinked solid, no unsupported object, no convention finding, no stale object.** `helperCount` 153: 67 sketches, 67 extrusions, 3 notch-cutter boxes and their fusion, 3 rail blanks, 9 screw-hole cylinders and 3 fusions of them.
- **37 parameters**, in sheet order.
- **Shape fingerprints**: 71 distinct; the 67 slats are all different; the 9 screws share one.
- Import wall time on this Mac: 1.8 to 2.2 s for 79 parts (`wallMs` 1753 and 2209 in two runs).

`wave_shelf_test.expected.json` is written by the generator, not copied from an import run. Slats: finished size `slat_t` × `SlatDepth` × `SlatHeight` and the box from each profile's evaluated properties; volume from the profile's vertices (shoelace formula) times `slat_t`, less one rail section per notch. Rails: box less the screw holes. Screws: cylinders. The generator checks each worked-out volume and box against FreeCAD's `Shape.Volume` and `optimalBoundingBox(False, False)`: the largest difference was 2 × 10⁻¹⁰.

## What the fixture is good for testing

- **Many parts, all different, one thickness**: 67 slats of 12 mm plywood, every one its own shape fingerprint. The cut list, identical-part grouping (nothing groups but the screws), and anything that will nest flat parts on a sheet.
- **Size**: 233 objects, 2,471 expressions, a 1.2 MB file; import in about 2 s.
- **Flat parts with curved outlines** measured along the part, and a parts list where the bounding rectangle is not the piece (fill about 0.78).
- **Parameter changes across many parts**: one value (`shelf_depth`, `drop`, `slat_t`) reshapes or moves all 67 slats at once; with a constant `shelf_depth`, the slats differ in height only; `rail_*_from`, `rail_*_to` change which slats are notched for which rail.
- **Bought parts in quantity** (nine identical screws) and parts that pass outside the model's outline into the wall.

## Tested

`build.log` of the committed file ends with `OK`. After the build and after each of eight recomputes (`shelf_depth` 200 → 260, `belly1_depth` 145 → 220, `drop` 295 → 250, `slat_t` 12 → 18, then each back), the generator checked: no object in error; every part one valid solid; no two parts overlapping by more than 0.001 mm³ (every pair whose boxes meet, `Shape.common`); every slat notched by exactly the rails whose range includes it, each notch the full rail section (so no rail shows above a slat's top or below its bottom, and no notch splits a slat or changes its height); FreeCAD's expression values equal to a Python copy of the formulas; the gap between slats positive; the highest point at Z = 0; the silhouette's steps and kinks within their limits (modelling choices, above). The largest bottom step in the variations was 46.8 mm (slats 38 and 39, with `belly1_depth` 220 mm), the largest kink 26.4 mm. Each recompute of the whole model took 1.0 to 1.2 s; the generator ran 21 s in all (3.2 s to build, the rest checking).

## Limits

- **Dimensions are estimates** read off the photo's dimensioned elevation (160 cm by 44 cm). The 67 slats were counted on it; the slat thickness (12 mm, about half the pitch), the wave parameters (fitted to the slat tops and bottoms read off the elevation, within about 25 mm everywhere except at the second belly, below) and everything not in the elevation are guesses. The model is 444 mm high; the photo says 440. It is not a copy of anyone's cut files: the geometry comes from this generator's own formulas.
- **Differs from the photo, by the owner's decision**: every slat projects the same 200 mm from the wall; and the second belly rises smoothly from the trough between the bellies instead of starting with a step, so slats 44 to 47 hang 38 to 145 mm lower than in the photo's elevation (slat 47: 232 mm against about 87), and the trough is shallower (slat 43, 125 mm). Its peak (slat 48, 248 mm) and its fade to the right are kept.
- **Differs from the photo otherwise**: the photo's slats may have a rounder front. The curve is 12 straight segments. The photo shows no fixing; the rails, notches and screws are this fixture's construction. Wall plugs, glue and any edge finish are not modelled; the screws have no heads.
- **Parameter range**: the slat ranges of the rails are parameters chosen for these values of the wave. A large change of `ramp_start`, `ramp_width`, `drop`, `rail_mid_z` or the bellies can make the underside too steep for the smoothness limits, or leave a rail showing above or below a slat it passes, or a slat on no rail; the generator's "hung right" check then fails. A rail low on a thin slat could also split it into two solids, which the same check and the solid check catch. Only the four changes listed above were tried.
- **Opening it in FreeCAD: not verified.** The file was built without FreeCAD's interface and holds no `GuiDocument.xml`. Whether the interface follows the `Visibility` flags the generator set, and how the 67 sketches with their extra `Slat` properties look in the property editor, was not checked: no interface was run. The sketch editor shows the profile with the wall on the left and the shelf to the right.
- No TechDraw pages, no nesting, no grain: the plywood's grain direction is Crafter's fact.

## Rebuilding

```
FREECAD_USER_HOME="$(mktemp -d)" CRAFTER_FIXTURE_OUT=/absolute/scratch/folder \
  /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/wave_shelf_build.py
# build.log in the scratch folder must end with OK
```

It writes `wave_shelf_test.FCStd`, `wave_shelf_test.expected.json` and `build.log` into the scratch folder. FreeCAD imports the script by its file name and writes `generator/__pycache__/` beside it before the script can stop that; delete it. A rebuild gives the same geometry and the same expected-result file but a byte-different `.FCStd`: do not replace the committed file unless the model changes, and then update its hash in `packages/bridge/src/testing/fixtures.ts`.
