# Square beam pendant fixture

A hanging light from a reference photo the owner supplied, made buildable: a square frame of four oak beams joined at the corners by exposed corner halvings, hung level from one ceiling point by four stainless wire ropes sleeved in jute rope, with an LED strip in an aluminium channel let into the underside of each beam near its inner edge. 39 parts with IDs and import hints, Part workbench, every dimension an expression on `Params`. Built 24 December 2026 with FreeCAD 26.3.0 on macOS, headless.

The photo is AI-generated and not buildable as drawn: its corners are interlocking blocks that cannot be assembled, its ropes pass through nothing and no wiring is shown. This model keeps the idea (four heavy rustic beams, a square frame hanging level from one canopy by four ropes to the corners, a strip of light under each beam near its inner edge) and replaces the construction with one a maker can build and hang.

| File | What it is |
| --- | --- |
| `square_beam_pendant_test.FCStd` | The model. Built by the generator, never rebuilt in place (a rebuild is byte-different; pin its SHA-256 in a test) |
| `square_beam_pendant_test.expected.json` | What `import` must report. Written by the generator from the finished document (below) |
| `preview.png` | Four wireframe views of the parts (front, side, top, isometric), for humans. Drawn once on 24 December 2026 by a throwaway script (every part's edges, discretised headless and projected); the script is not in the repository, so the picture is not rebuilt with the model |
| `generator/beam_pendant_build.py` | Builds the model from nothing, changes parameters four times and back, checks every time; `build.log` ends with `OK` |

## What is inside

Millimetres, Z up, the underside of the frame at Z = 0, the frame centred on the Z axis with its sides along X and Y, the ceiling at the top of the canopy (Z = 990). Corners are numbered clockwise seen from above: `+X+Y`, `+X-Y`, `-X-Y`, `-X+Y`. Beam 1 is the beam along X on the +Y side; beams 2, 3 and 4 follow clockwise.

| ID | Object | Label | Layer | Material | Kind | Finished size (mm) |
| --- | --- | --- | --- | --- | --- | --- |
| `P-001` | `Beam1` | Beam 1 (+Y side, feed entry) | `wood` | `Oak, European` | `made` | 90 × 120 × 1000 |
| `P-002` | `Beam2` | Beam 2 (+X side) | `wood` | `Oak, European` | `made` | 90 × 120 × 1000 |
| `P-003` | `Beam3` | Beam 3 (-Y side) | `wood` | `Oak, European` | `made` | 90 × 120 × 1000 |
| `P-004` | `Beam4` | Beam 4 (-X side) | `wood` | `Oak, European` | `made` | 90 × 120 × 1000 |
| `P-005`–`P-008` | `CornerEyeBolt0`–`3` | Corner eye bolt +X+Y, +X-Y, -X-Y, -X+Y | `base` | Stainless steel A4, forged collar eye bolt M10, long shank | `bought` | 25 × 45 × 134 |
| `P-009`–`P-012` | `FlangeNut0`–`3` | Flange nut (same corners) | `base` | Stainless steel A4, flange nut M10 (DIN 6923) | `bought` | 10 × 22 × 22 |
| `P-013`–`P-016` | `WireRope0`–`3` | Wire rope (same corners) | `base` | Stainless steel wire rope A4, 3 mm 7x19 | `made` | 3 × 3 × 911.081 |
| `P-017`–`P-020` | `JuteRope0`–`3` | Jute rope (same corners) | `base` | Jute rope, three-strand, 16 mm | `made` | 16 × 16 × 841.081 |
| `P-021` | `Ring` | Ring | `base` | Stainless steel A4, welded ring 8 x 50 mm | `bought` | 8 × 66 × 66 |
| `P-022` | `CeilingEyeBolt` | Ceiling eye bolt | `base` | Stainless steel A4, forged collar eye bolt M10 (DIN 580) | `bought` | 25 × 45 × 98 |
| `P-023` | `Spacer` | Spacer tube | `base` | Stainless steel tube 18 x 4 | `made` | 18 × 18 × 38.5 |
| `P-024` | `MountingPlate` | Mounting plate | `base` | Steel flat bar 40 x 10, zinc plated | `made` | 10 × 40 × 180 |
| `P-025` | `Canopy` | Canopy | `stone` | Spun steel, black powder coat | `bought` | 50 × 220 × 220 |
| `P-026`–`P-029` | `LedChannel1`–`4` | LED channel 1–4 | `electrical` | Aluminium U-profile 16 x 12, anodised | `made` | 12 × 16 × 730 |
| `P-030`–`P-033` | `Diffuser1`–`4` | Diffuser 1–4 | `electrical` | Opal polycarbonate | `made` | 1.5 × 13.6 × 730 |
| `P-034`–`P-037` | `LedStrip1`–`4` | LED strip 1–4 | `electrical` | 24 V LED strip, 2700 K, 10 W/m | `made` | 1.5 × 10 × 710 |
| `P-038` | `Driver` | Driver | `electrical` | 24 V constant-voltage LED driver, 40 W | `bought` | 30 × 42 × 150 |
| `P-039` | `FeedCable` | Feed cable | `electrical` | 2-core flex 0.75 mm2, 24 V side, natural colour | `made` | 6 × 6 × 978.435 |

Only `Oak, European` is in Crafter's seeded list; the other materials are reported as unmapped, which is expected. Each part has a `CrafterNote` with what a maker needs. No part is on the `safety` layer: nothing in this design exists only as a second line of protection (see Hanging).

### The corner joint

**Reading of "half-lap angled joint".** It is read here as the corner halving, also called the angle halving joint or corner half-lap: at each corner both beams are cut to half their height over the width of the other beam, one keeping its upper half and one its lower half, and they lap over each other. The joint is exposed: on each outer face the end grain of one lap shows (the upper half on one face, the lower half on the other) and the joint line shows across the top and across the underside. The other reading is the **mitred halving** (mitred half-lap): one half of each lap is cut back to a 45° mitre, so the face it is seen from (here the underside, the face people see) shows only a diagonal mitre line and no end grain, and the lap is hidden behind it. That would change, in this model, one of the two lap cutters per beam end from a square box to a 45° triangular prism; it hides the end grain the owner asked to see, has less glue area and a weak short-grain tip at the mitre, and leaves the pinwheel arrangement, the bolts and the parts list as they are. If the mitred version was meant, say so and the cutters change.

Each lap is cut from the same parameters on both members: the lower-half cutter of one beam and the upper-half cutter of the other share the joint plane `lap_h` and the shoulders at `in_half`, so the two laps touch along the joint plane and both shoulders and do not overlap. The generator checks after every recompute that each corner square is exactly filled by the two laps less the bolt hole, the counterbore and the wire channel (the "corner gaps" in `build.log`, 0.000 mm³ at every step) and that the joint plane is at half height.

**Pinwheel.** Every beam keeps its lower half at the corner ahead of it (clockwise) and its upper half at the corner behind it, so all four beams are the same piece turned by 90°. Beams 2, 3 and 4 have the same shape fingerprint (`v1:a25eb407b7a84f92`); beam 1 differs only by the feed cable's entry bore (`v1:af1ec54a0fa63cdf`, 4,021 mm³ less). This is the hex pendant's pattern: one piece with the cable entry, the rest identical.

**Fixing.** Each corner is glued and bolted with one M10 collar eye bolt straight down through both laps at the corner square's centre, with a flange nut in a 32 mm counterbore under the lower lap. The eye bolt is the joint's bolt and the suspension point at once: the line pulls up on the eye, the nut lifts the lower lap, and the upper lap rests on it, so the joint never depends on the glue to carry the frame. The eye's collar sits on top and the eye stands above the corner, visible, like the exposed joint. No oak peg is added: glue over 120 × 120 mm plus a clamping bolt is what I would use; a peg beside the bolt would add four parts for redundancy only.

### Hanging

- **Load path.** Ceiling structure → two anchors (not modelled, they depend on the ceiling) → steel mounting plate, tapped M10 → M10 collar eye bolt (DIN 580 pattern, rated about 230 kg vertical), which also clamps the canopy against a spacer tube → welded stainless ring hanging in its eye → four 3 mm 7×19 stainless wire ropes, each with a thimble loop and pressed ferrule at both ends (not modelled), top loops side by side on the ring → the four corner eye bolts → the frame.
- **Why wire inside jute.** A natural jute rope over people's heads rots, stretches and creeps, and its strength is not rated, so it carries nothing here: it is a 16 mm three-strand sleeve with the wire rope laid into its core (open the lay and lay the wire in, or buy jute-look rope sold with a steel core), whipped tight at both ends. The wire rope is the rated part and is what you see go into the thimbles at each end. A separate steel safety line next to a load-bearing jute rope was the alternative; it puts a second, visible line beside each rope and still leaves jute bearing load.
- **Mass and load.** Oak volume 37.35 dm³ (the four beams as modelled), so at 700 kg/m³ the frame is **26.1 kg**; with eye bolts, nuts, wire ropes, jute, channels, diffusers and strips about **27.9 kg** hangs on the four lines. Per line: 68.5 N vertical (7.0 kg), at 42.05° from vertical a **tension of 92.3 N (9.4 kgf)** and an inward pull on each corner of 61.8 N. A 3 mm 7×19 stainless rope breaks at roughly 5 kN (manufacturers' tables, not checked for a product), so even after ferrule losses each line has a margin of about 50; the frame also stays hung if one line fails (it tilts onto three). The single points are the ceiling eye bolt, the plate and the ceiling anchors; rate them for at least five times 28 kg (140 kg), which an M10 collar eye bolt and two proper anchors in concrete or a joist do with room to spare. That is the reason there is no `safety` part.
- **The section.** 120 × 90 mm (sawn from 125 × 100 or resawn from a wider beam and planed) gives 26 kg of oak, heavy for a pendant though within what the hardware above carries. The variation run shows **100 × 80 mm gives 19.7 kg** at the same frame size; the photo's look argues for the heavier section, the ceiling and the installer's arms for the lighter one. Not decided here.
- **Geometry.** All derived: the line runs from just above each corner eye (`line_bot_z`) to just below the ring (`line_top_z`), with the four upper ends `hook_r` = 12 mm from the centre; `line_run` 610.254, `line_rise` 676.505, `line_len` 911.081 mm, `line_angle` 42.05° from vertical (a maker should keep this under about 45°). Cut lengths: `wire_cut_len` 1151.081 mm with 120 mm per end for the loop, `rope_len` 841.081 mm.

### Light, wiring, canopy

- **Light.** In each beam's underside a 16 × 12 mm groove, its centre line 20 mm from the inner face, stopping 15 mm short of the corner laps so it never cuts into them. In it an aluminium U-profile glued in, open downwards, an opal diffuser clipped flush with the underside, and a 24 V strip on the profile's floor. One strip per beam: `chan_len` 730 mm for channel and diffuser, `strip_len` 710 mm for the strip (10 mm at each end for end caps and leads). About 28 W at 10 W/m, so a 40 W driver runs at 71 %.
- **Wiring.** The driver sits in the canopy. The 24 V feed leaves the canopy through a cable gland, runs down beside the `+X+Y` line (the cable is in a vertical plane parallel to the line's, 19 mm from it, 8.4 mm clear of the jute; tie it to the rope), and goes into an 8 mm entry bore in the top of beam 1 between its groove's end and the lap, down into the wire channel. Round every corner a 10 × 10 mm wire channel is routed in the underside, along the first beam's groove line into its lap and back out along the next beam's groove line over the joint line to that beam's groove end; the strips' leads run in it and the strips are wired in parallel round the frame. The channel at the fourth corner is cut too, to keep the beams identical (it can close the ring for a second feed). The channels are open on the underside; a thin oak slip over each is not modelled. The link wires themselves are not modelled.
- **Canopy.** A spun steel cup, 220 × 50 mm, drilled for the eye bolt and the gland; mains comes in from the ceiling. Inside it, the mounting plate against the ceiling, the spacer round the eye bolt, and the driver (150 × 42 × 30 mm) on the floor beside the spacer. The generator checks after every recompute that the driver's corners stay inside the canopy (93.6 mm from the centre against an inside radius of 108.5 mm) and that it clears the plate.

### Parameters

Column B of `Params`, with an alias, and column C, in sheet order. Values are estimates from the photo (sizes) and choices for a buildable fitting (hardware).

| Alias | Value | What it sets |
| --- | --- | --- |
| `frame_size` | 1000 mm | Frame: outer size, square, along X and Y; also each beam's length |
| `beam_w` | 120 mm | Beam: width in plan, inner face to outer face |
| `beam_h` | 90 mm | Beam: height; each lap of a corner halving is half of it |
| `drop` | 900 mm | Hanging: ceiling to the top face of the frame |
| `groove_w` | 16 mm | LED groove in the underside: width; also the LED channel's outer width |
| `groove_d` | 12 mm | LED groove: depth; also the LED channel's outer depth |
| `groove_in` | 20 mm | LED groove: distance from the beam's inner face to the groove's centre line |
| `groove_stop` | 15 mm | LED groove: how far each end stops short of the corner laps |
| `link_w` | 10 mm | Wire channel routed in the underside round each corner, groove end to groove end: width |
| `link_d` | 10 mm | Wire channel round each corner: depth |
| `prof_wall` | 1.2 mm | LED channel: wall thickness |
| `diff_t` | 1.5 mm | Diffuser: thickness |
| `strip_w` | 10 mm | LED strip: width |
| `strip_t` | 1.5 mm | LED strip: thickness |
| `strip_end` | 10 mm | LED strip: distance from each end of its channel (end caps and leads) |
| `bolt_d` | 10 mm | Eye bolts (corners and ceiling): shank diameter, M10 |
| `hole_d` | 11 mm | Bolt holes through the laps and the canopy floor: diameter |
| `collar_d` | 25 mm | Eye bolts: collar diameter |
| `collar_h` | 8 mm | Eye bolts: collar height |
| `eye_id` | 25 mm | Eye bolts: inside diameter of the eye |
| `eye_t` | 10 mm | Eye bolts: section diameter of the eye |
| `nut_af` | 17 mm | Flange nut under each corner: size across flats |
| `nut_h` | 10 mm | Flange nut: height including the flange |
| `flange_d` | 22 mm | Flange nut: flange diameter |
| `flange_t` | 2 mm | Flange nut: flange thickness |
| `cb_d` | 32 mm | Counterbore for the nut under each corner: diameter |
| `cb_h` | 14 mm | Counterbore for the nut: depth from the underside |
| `entry_d` | 8 mm | Feed cable entry bore, top face of beam 1 down to the wire channel: diameter |
| `wire_d` | 3 mm | Wire rope: diameter (stainless 7x19) |
| `rope_d` | 16 mm | Jute rope round each wire rope: diameter |
| `rope_core_d` | 4 mm | Jute rope: the core space the wire rope lies in, diameter |
| `loop_gap` | 15 mm | Suspension lines: the straight wire stops this far short of each eye and of the ring (thimble and ferrule) |
| `loop_extra` | 120 mm | Wire rope: extra length at each end for the thimble loop and ferrule |
| `rope_off_b` | 30 mm | Jute rope: its lower end, measured along the line above the wire's lower end |
| `rope_off_t` | 40 mm | Jute rope: its upper end, measured along the line below the wire's upper end |
| `hook_r` | 12 mm | Suspension lines: horizontal distance of each line's upper end from the centre (the thimbles side by side on the ring) |
| `ring_id` | 50 mm | Ring: inside diameter |
| `ring_t` | 8 mm | Ring: wire diameter |
| `canopy_d` | 220 mm | Canopy: outer diameter |
| `canopy_h` | 50 mm | Canopy: height, ceiling to its floor |
| `canopy_t` | 1.5 mm | Canopy: wall thickness |
| `plate_l` | 180 mm | Mounting plate: length (along X) |
| `plate_w` | 40 mm | Mounting plate: width |
| `plate_t` | 10 mm | Mounting plate: thickness; the ceiling eye bolt screws into it |
| `anchor_d` | 9 mm | Mounting plate: holes for the two ceiling anchors, diameter |
| `anchor_pitch` | 140 mm | Mounting plate: distance between the two anchor holes |
| `spacer_d` | 18 mm | Spacer tube between canopy floor and mounting plate: outer diameter |
| `driver_l` | 150 mm | Driver: length (along X) |
| `driver_w` | 42 mm | Driver: width |
| `driver_h` | 30 mm | Driver: height |
| `driver_gap` | 5 mm | Driver: clearance from the spacer tube |
| `feed_d` | 6 mm | Feed cable: diameter |
| `feed_off` | 50 mm | Feed cable: Y of its cable gland in the canopy floor (its X follows, so it runs parallel to the +X+Y line) |
| `gland_d` | 12.5 mm | Canopy floor: hole for the feed cable's gland, diameter |
| `feed_extra` | 300 mm | Feed cable: extra length inside the canopy to the driver and down the entry bore |

Derived, each a formula with a comment starting `Derived:` (values at the design point):

| Alias | Value | Is |
| --- | --- | --- |
| `in_half` | 380 mm | centre to the frame's inner faces; where each lap's shoulder is |
| `corner_c` | 440 mm | centre to the corner bolts, along X and along Y |
| `lap_h` | 45 mm | height of the joint plane of each corner halving |
| `groove_end`, `groove_y` | 365, 400 mm | centre to each groove end along the beam, and to the groove's centre line across it |
| `chan_len` | 730 mm | LED channel and diffuser cut length, one per beam |
| `strip_len` | 710 mm | LED strip cut length, one per beam |
| `entry_x` | 372.5 mm | X of the entry bore in beam 1 |
| `eye_mid_r`, `ring_mid_r` | 17.5, 29 mm | mid radius of an eye's section and of the ring's wire |
| `ceil_z`, `canopy_z`, `ceye_z`, `ring_z` | 990, 940, 914.5, 877.505 mm | heights of the ceiling, the canopy's underside, the ceiling eye's centre and the ring's centre (resting on both edges of the eye's bore) |
| `line_top_z`, `line_bot_z` | 829.505, 153 mm | heights of each wire rope's upper and lower end |
| `line_run`, `line_rise`, `line_len`, `line_angle` | 610.254 mm, 676.505 mm, 911.081 mm, 42.053 deg | each suspension line's horizontal run, rise, straight length and angle from vertical |
| `wire_cut_len`, `rope_len` | 1151.081, 841.081 mm | wire rope cut length with both loops; jute rope length |
| `feed_top_x`, `feed_run`, `feed_rise`, `feed_len`, `feed_angle` | 22.5 mm, 494.975 mm, 844 mm, 978.435 mm, 30.390 deg | the feed cable's gland X, run, rise, straight length and angle from vertical |
| `feed_cut_len` | 1278.435 mm | feed cable cut length |

## Modelling choices

- **Part workbench, no sketches**, as the hex pendant: `Part::Box`, `Part::Cylinder`, one `Part::Torus` (the ring), a `Part::Prism` hexagon per nut, combined with `Part::Cut` and `Part::MultiFuse`. Every size, position and line angle is an expression on `Params`. Chosen because everything here is a box or a cylinder, which primitives and booleans do robustly headless; PartDesign would need a sketch per box and add nothing.
- **One beam, turned four times, without rotations.** The beam's blank, lap cutters, groove, wire channels, holes and its LED parts are written once in beam 1's frame and turned clockwise by 0°, 90°, 180° and 270° by rewriting the expressions (x, y → y, −x), so every box stays axis-aligned with no rotation in its `Placement`. That is why beams 2 to 4 and the four of each LED part come out exactly congruent (identical volumes and fingerprints).
- **Each beam is its blank minus one fused set of cutters** (two laps, groove, the wire channel legs and bolt holes of both its corners, the counterbore under its lower lap; beam 1 also the entry bore). The wire channel legs and bolt holes are each one helper shared by the two beams of a corner. Cutters run 1 mm past the faces they open so no cutter face lies on a part face; the joint plane and the shoulders are exact.
- **Eye bolts' eyes are flat rings**, two cylinders, square in section, not tori. A torus fused to the collar gave volumes that differed between the four congruent corner bolts by 0.6 mm³ (so four shape fingerprints) and broke into two or three solids after a parameter change; the flat ring is exact and stable. The shanks end inside the collars for the same reason. The ring itself stays a torus: on its own it is exact.
- **Ropes and cables are straight cylinders at their true length** between their end points, as the hex pendant's suspension cables are; the jute rope is a tube round the wire rope with a 4 mm core (0.5 mm clear of the wire). Each lies in a vertical plane through its corner's diagonal, tilted by `line_angle` about a fixed horizontal axis; the feed cable is tilted the same way, parallel to the `+X+Y` line, so no rotation axis has to follow a parameter.
- **Visibility**: the generator sets FreeCAD's `Visibility` flag, parts shown, helpers hidden. Whether FreeCAD's interface follows that flag in a file saved without view data was not checked (no interface was run).

## What `import` reports

39 parts, `P-001` to `P-039`, none with a problem; no unlinked solid; `helperCount` 106; no unsupported object; no convention finding; `staleObjectNames` empty; 83 parameters. The import took about 0.8 s (`wallMs` 800).

Shape fingerprints group: beams 2–4; the four corner eye bolts; the four nuts; the four wire ropes; the four jute ropes; the four channels, the four diffusers, the four strips. Beam 1 and the single parts (ring, ceiling eye bolt, spacer, plate, canopy, driver, feed cable) stand alone. Four congruent nuts report two different `method`s (`planar-faces` and `planar-face-and-principal-axis`) with the same sizes.

`square_beam_pendant_test.expected.json` holds that, in the format of the other fixtures. Worked out from the parameters: the finished size and box of the four beams; everything of the LED channels, diffusers, LED strips, the driver, the mounting plate and the spacer tube; the finished size and volume of the wire ropes, jute ropes and feed cable; the ring's volume. Regression pins, measured with FreeCAD's API on the generated shapes (`Shape.Volume`, `Shape.optimalBoundingBox(False, False)`): the beams' volumes, the boxes of the tilted ropes and cable and of the ring, and every value of the eye bolts, nuts and canopy. Finished sizes not worked out come from the bridge's own `crafter_size.py`, which the generator imports from `packages/bridge/freecad` (with `sys.dont_write_bytecode` set), so they pin the bridge's current result. Every worked-out value was checked against the measure before the file was written.

`boxFill` from the import: beams 0.864 (beam 1) and 0.865, corner eye bolts 0.138, nuts 0.409, wire ropes 0.785, jute ropes 0.736, ring 0.263, ceiling eye bolt 0.163, spacer 0.543, plate 0.971, **canopy 0.044**, channels 0.235, diffusers, strips and driver 1, feed cable 0.785. Only the canopy is below 0.1, so Crafter treats its box as not being its size; it is a bought spun cup, which is right.

## Good for testing

- Identical-part grouping with one odd piece out (beams 2–4 and beam 1), and seven groups of four.
- Corner halvings: two parts that touch along a joint plane and two shoulders and must not be reported as overlapping; a helper (wire channel leg, bolt hole) that cuts two parts.
- Thin flexible parts (ropes, cables) as tilted cylinders whose cut length is also a derived parameter; a tube round a cylinder.
- A part whose box is not its size (the canopy), twelve `bought` parts and fourteen unmapped materials, four layers.
- A pendant hung from the ceiling: the highest point (990 mm) and the lowest (0) both in the model.
- Parameter change and recompute: the generator changes `frame_size` 1000 → 1200 with `drop` 900 → 750; `beam_w` 120 → 100, `beam_h` 90 → 80, `groove_in` 20 → 16, `groove_stop` 15 → 25; `drop` → 700, `hook_r` 12 → 30, `canopy_d` 220 → 260, `feed_off` 50 → 70; `frame_size` → 800, `beam_h` → 100, `cb_h` 14 → 20; each back to the design. After every recompute: no object in error, every part one valid solid, no two parts overlapping by more than 0.001 mm³, each corner square exactly filled by its two laps (less hole, counterbore and channel) with the joint plane at half height, the feed cable clear of the line, the eye bolt, the ring, the canopy and the beam, the driver inside the canopy, the lowest point at Z = 0 and the highest at the ceiling. All passed.

## Limits

- **Dimensions are estimates** from an AI-generated photo with no scale: frame 1000 mm, beams 120 × 90 mm, 900 mm below the ceiling, chosen inside the ranges the photo suggests. Hardware sizes are typical catalogue sizes from general knowledge (M10 eye bolts, 3 mm wire rope, a 40 W driver of about 150 × 42 × 30 mm), not checked against a product. This is a fixture, not a design for sale.
- **Differs from the photo**: the corners are corner halvings with a bolt, not the photo's interlocking blocks; the lines end on eye bolts at the corner centres instead of wrapping over the corners; the load is carried by wire rope inside the jute; the ring and eye bolt replace the photo's unclear hook cluster; there is a feed cable, an entry bore and wire channels the photo does not show; the strips stop 25 mm short of the laps (groove stop plus end cap), the photo's run nearly to the corners. The beams' rustic surface, checks and arrises are not modelled.
- **Decided because "realistic" required it, not shown in the photo**: the corner halving's pinwheel arrangement; glue plus one through eye bolt per corner as the fixing; the eye bolt doubling as the suspension point; the counterbored flange nut under each lower lap; stainless wire rope as the load-bearing line, jute as a sleeve; thimble loops and ferrules; a welded ring on one collar eye bolt; a tapped steel mounting plate on two structural anchors; the spacer tube that lets the eye bolt clamp the canopy; the driver in the canopy and its size; the feed route along one line through a gland and an entry bore; one strip per beam in a profile with a diffuser, stopping short of the laps; the routed wire channels round the corners; the line angle kept near 42°; the mass check and the lighter section it argues for.
- **Not modelled**: thimbles, ferrules, the cable gland, cable ties, the ceiling anchors, the driver's screws, channel end caps, the link wires, oak slips over the wire channels, glue, finish; the eye bolts' threads (holes are the shank size; nut and plate threads are holes at the shank's diameter).
- **Simplified**: the eyes of the eye bolts are square in section (above). The jute rope is a straight tube; a real three-strand rope with a wire laid into its core.
- **Not verified**: opening the file in FreeCAD's interface (visibility, colours; a headless save has none); that 840 mm of three-strand jute can be opened and a wire laid into it without it unlaying (jute-look rope with a steel core is the fallback); product ratings (eye bolt WLL, wire rope breaking load, ring rating, anchors) beyond general knowledge; that the frame hangs level (it does if the four wire ropes are equal and the frame's centre of mass is at its centre; beam 1's entry bore shifts it by a negligible amount); electrical design (driver rating, cable size, voltage drop round the frame).
- The expected-result file pins the bridge's finished-size results for parts whose sizes are not worked out (above).

## Rebuilding

```
FREECAD_USER_HOME="$(mktemp -d)" CRAFTER_FIXTURE_OUT=/absolute/scratch/folder \
  /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/beam_pendant_build.py
# build.log in that folder must end with OK
```

`CRAFTER_BRIDGE_FREECAD` overrides where the generator finds `crafter_size.py` (default: `packages/bridge/freecad` relative to the generator). Running the script in place leaves a `__pycache__/` beside it (FreeCAD imports a `.py` script by its file name, spike S1); delete it. The build takes about 8 s. A rebuild is byte-different; replace the committed model only if the model changes, and update its hash in `packages/bridge/src/testing/fixtures.ts`.
