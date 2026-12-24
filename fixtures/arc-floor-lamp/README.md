# Arc floor lamp fixture

A floor lamp from a reference photo the owner supplied: one bar of oak, of constant section, bent to a single circular arc, its foot housed in a square oak base block, a strip of light set into the arc's concave face. Seven parts with IDs and import hints, Part workbench, every dimension an expression on `Params`. Built 24 December 2026 with FreeCAD 26.3.0 on macOS, headless.

| File | What it is |
| --- | --- |
| `arc_floor_lamp_test.FCStd` | The model. Built by the generator, never rebuilt in place (a rebuild is byte-different; pin its SHA-256 in a test) |
| `arc_floor_lamp_test.expected.json` | What `import` must report. Written by the generator from the finished document (below) |
| `preview.png` | Four wireframe views of the parts (front, side, top, isometric), for humans. Drawn once on 24 December 2026 by a throwaway script (every part's edges, discretised headless and projected); the script is not in the repository, so the picture is not rebuilt with the model |
| `generator/arc_lamp_build.py` | Builds the model from nothing, changes parameters four times and back, checks every time; `build.log` ends with `OK` |

## What is inside

Millimetres, Z up, the underside of the base at Z = 0, the base centred on the origin, the arc in the XZ plane, Y across the bar. Looking along +Y (front) the bar leans out to -X from its foot, bulges furthest to -X at mid-height and comes back so that its top end is a little to +X of the base's centre; the lit face looks towards +X, the mains lead runs off to -X along the floor. That is the photo's view.

| ID | Object | Label | Layer | Material | Kind | Finished size (mm) |
| --- | --- | --- | --- | --- | --- | --- |
| `P-001` | `Base` | Base | `wood` | `Oak, European` | `made` | 65 × 220 × 220 |
| `P-002` | `Arc` | Arc | `wood` | `Oak, European` | `made` | 30 × 186.744 × 1475.205 |
| `P-003` | `LedChannel` | LED channel | `electrical` | Aluminium, anodised | `made` | 16 × 128.225 × 1369.425 |
| `P-004` | `Diffuser` | Diffuser | `electrical` | Opal polycarbonate | `made` | 13.6 × 119.725 × 1363.698 |
| `P-005` | `LedStrip` | LED strip | `electrical` | 24 V LED strip, 2700 K | `made` | 10 × 120.152 × 1368.617 |
| `P-006` | `Driver` | Driver | `electrical` | 24 V constant-voltage LED driver, 20 W | `bought` | 20 × 40 × 120 |
| `P-007` | `MainsLead` | Mains lead | `electrical` | 2-core flex, 0.75 mm2, with plug | `made` | 6 × 6 × 1500 |

Only the two oak materials are in Crafter's seeded list; the other five are reported as unmapped, which is expected. Each part also has a `CrafterNote` with what a maker needs (how the arc is made, where the driver goes).

- **Base**: an oak block. On top, a mortise that houses the bar's foot: it is cut by the bar's own arc (the same cylinders and trim box, not the bar itself), so it leans with the bar and fits it exactly, 30 mm deep, with a level floor. Underneath, a recess for the driver and the wire bore beside it, and a slot from the recess to the edge for the mains lead.
- **Arc**: the bar, 50 × 30 mm, one solid. Its foot is cut level and sits on the mortise floor; its top end is cut square to the arc. A 16 × 10 mm groove runs along the concave face, stopping 30 mm (along the arc) short of the top end and of the base's top face. A straight 8 mm wire bore runs from the centre of the foot up to the groove floor at the groove's lower end, and on down through the base into the driver recess.
- **LED channel**: an aluminium U-profile bent to the arc, filling the groove exactly, open towards the lit face.
- **Diffuser**: opal strip in the channel's mouth, flush with the concave face.
- **LED strip**: on the channel's floor.
- **Driver**: a box placeholder for the driver, screwed to the ceiling of the recess, beside the wire bore so the strip's leads come down next to its output end.
- **Mains lead**: from the driver's other end, along the slot and 1.5 m along the floor.

### Parameters

Column B of `Params`, with an alias, and column C, in sheet order. Values are estimates from the photo (below).

| Alias | Value | What it sets |
| --- | --- | --- |
| `lamp_height` | 1500 mm | Bar: height of the centre of its top end above the floor |
| `sagitta` | 130 mm | Arc: sagitta of the bar's centre line, measured from the chord between the base's top face and the top end |
| `lean` | 2 deg | Arc: tilt of that chord from vertical, top end towards the lit (concave) side |
| `bar_t` | 50 mm | Bar: section thickness in the plane of the arc, convex face to lit face |
| `bar_w` | 30 mm | Bar: section width across the arc (Y); also the width of the lit face |
| `groove_w` | 16 mm | Groove in the lit face: width; also the LED channel's outer width |
| `groove_d` | 10 mm | Groove in the lit face: depth; also the LED channel's outer depth |
| `light_inset` | 30 mm | Light: distance along the arc from the top end, and from the base's top face, to each end of the groove |
| `prof_wall` | 1.2 mm | LED channel: wall thickness |
| `diff_t` | 1.5 mm | Diffuser: thickness |
| `strip_w` | 10 mm | LED strip: width |
| `strip_t` | 1.5 mm | LED strip: thickness |
| `base_size` | 220 mm | Base: length and width, square |
| `base_t` | 65 mm | Base: thickness |
| `mortise_d` | 30 mm | Housed foot: depth of the mortise in the base, measured vertically |
| `bore_d` | 8 mm | Wire bore up through the base and the bar's foot into the groove: diameter |
| `driver_l` | 120 mm | Driver: length (along X) |
| `driver_w` | 40 mm | Driver: width |
| `driver_h` | 20 mm | Driver: height |
| `driver_clear` | 3 mm | Driver recess under the base: clearance round the driver and below it |
| `lead_d` | 6 mm | Mains lead: diameter |
| `lead_slot` | 7 mm | Slot under the base for the mains lead: width and height |
| `lead_len` | 1500 mm | Mains lead: length from the driver to the plug |

Derived, each a formula with a comment starting `Derived:` (values at the design point):

| Alias | Value | Is |
| --- | --- | --- |
| `chord` | 1435.875 mm | chord of the centre line, base top face to top end |
| `half_ang` | 20.527 deg | half the angle the arc spans over that chord, `2 * atan(2 * sagitta / chord)` |
| `arc_r` | 2047.439 mm | radius of the centre line |
| `centre_x`, `centre_z` | 1941.326, 715.582 mm | the arc's centre |
| `r_in`, `r_floor` | 2022.439, 2032.439 mm | radius of the lit face and of the groove floor |
| `foot_z` | 35 mm | height of the mortise floor |
| `ang_top`, `ang_base`, `ang_foot` | 22.527, -18.527, -19.415 deg | angles at the centre (from -X, positive up) of the top end, the base's top face and the foot |
| `ang_light_top`, `ang_light_foot` | 21.688, -17.688 deg | angles of the groove's ends |
| `bar_len` | 1498.781 mm | developed length of the bar along its centre line, foot to top end |
| `chan_len` | 1393.313 mm | developed length of the LED channel, at the middle of its depth |
| `diff_len` | 1390.393 mm | developed length of the diffuser, at the middle of its thickness |
| `led_len` | 1395.409 mm | LED strip length, at the middle of its thickness |
| `foot_x`, `groove_x`, `groove_z` | 10.313, 4.967, 98.071 mm | the wire bore's two points: the foot's centre and the groove floor at its lower end |
| `bore_tilt`, `bore_below`, `bore_len`, `bore_mid_x`, `bore_mid_z`, `bore_angle` | -4.845 deg, 13.047 mm, 84.344 mm, 7.853 mm, 64.021 mm, 4.845 deg | the wire bore cutter's line, length, midpoint and turn |
| `driver_y` | 27 mm | Y of the driver's and the lead's centre line, beside the bore |

The developed lengths are exact for a circular arc: radius times angle, the angle converted from degrees (`* pi / 180 deg`).

## Modelling choices

- **Part workbench, no sketches.** Every curved piece is a band between two `Part::Cylinder`s on the arc's axis (parallel to Y through `centre_x`, `centre_z`), cut one from the other, then `Part::MultiCommon` with boxes turned about Y that trim its ends. Radii, heights, box sizes, positions and turn angles are all expressions on derived parameters. This was chosen because it needs no sketch solver and no sweep: primitives and booleans are what the hex pendant proved robust headless. A sketch of the arc profile padded across the width would need the solver to keep two arcs and two radial lines in place through big changes of radius and angle; a sweep along an arc would need a path object and a section placed on it; neither was tried. The approach held through every variation the generator runs (below), including a radius change from 1725 to 3318 mm.
- **The arc is one solid.** In a workshop it would be glued up from thin oak laminations bent on a former to `arc_r` and planed to section (the strong way: the grain follows the curve), or sawn from one board 30 mm thick and about 187 mm wide (grain runs out at the ends, about 20° at the foot, where the load is greatest). The note on the part says both. Laminations are not modelled. Crafter's finished size is the board it could be sawn from, 30 × 186.744 × 1475.205 mm, with `boxFill` 0.245; the developed length `bar_len` (1498.781 mm) is what a laminator needs, plus waste.
- **Housed foot, not a tenon.** The full section goes 30 mm into the base, foot cut level on a level mortise floor. A shouldered tenon would need the shoulders cut to meet the base's top face at the lean angle; the housing is simpler and as strong in glue area. The mortise cutter is built from the bar's own ring and top trim with a slab for the depth, so it is the bar's foot exactly; the bar itself is not used as a cutter.
- **Groove, channel, diffuser and strip share their end trims**, so they stop together, 30 mm along the arc from the top end and from the base's top face. The channel's outside is the groove's size from the same parameters, the diffuser and strip sit inside the channel's cavity; nothing overlaps, faces touch.
- **The wire bore** is one straight `Part::Cylinder` that cuts both the bar and the base, a helper. It runs from the foot's centre to the groove floor at its lower end, so it stays inside the bar for any reasonable section (checked at every variation) and comes out in the driver recess beside the driver. To keep its turn angle between 0 and 180 deg about a fixed axis whichever way the bore tilts, the cylinder is centred on the bore's midpoint and turned by `bore_angle = mod(180 deg - bore_tilt; 180 deg)`; the generator checks after every recompute that the cylinder's axis is on the bore's line, and one variation tilts it the other way (`bore_tilt` +8.6 deg).
- **The driver in the base.** The photo shows no driver, only a lead leaving the base at floor level, and the base is thick (about 0.3 of its width), so the driver goes in a recess underneath. An inline driver on the lead would have worked as well. The mains lead is modelled to its full length, lying straight on the floor; that is its cut length.
- **Visibility**: the generator sets FreeCAD's `Visibility` flag on every object, parts shown, helpers hidden. Whether FreeCAD's interface follows that flag in a file saved without one was not checked (no interface was run), as for the starter model.

## What `import` reports

Seven parts, `P-001` to `P-007`, none with a problem; no unlinked solid; `helperCount` 33 (cylinders, boxes and booleans); no unsupported object; no convention finding; `staleObjectNames` empty; 50 parameters. The import took about 0.4 s (`wallMs` 394).

`arc_floor_lamp_test.expected.json` holds that, in the format of the other fixtures. Worked out from the parameters: the Base's finished size and box, and every value of the Driver and the MainsLead. Regression pins, measured with FreeCAD's API on the generated shapes (`Shape.Volume`, `Shape.optimalBoundingBox(False, False)`): the Base's volume and everything of the Arc, LED channel, Diffuser and LED strip. Their finished sizes come from the bridge's own `crafter_size.py`, which the generator imports from `packages/bridge/freecad` (with `sys.dont_write_bytecode` set, so it leaves no `__pycache__` there). That makes those four sizes a pin of the bridge's current result, not an independent check.

`boxFill` (volume over the finished-size box) from the import: Base 0.931, Arc 0.245, LED channel 0.020, Diffuser 0.013, LED strip 0.013, Driver 1, Mains lead 0.785. **The channel, diffuser and strip are below 0.1**, so Crafter treats their box as not being the size; their cut lengths are `chan_len`, `diff_len` and `led_len`. The arc is above 0.1, so its box, the board it could be sawn from, counts as its size.

## Good for testing

- A bent part whose box is its size (the arc, sawn from a board) next to bent parts whose box is not (channel, diffuser, strip) and whose length comes from a derived parameter.
- Three bent parts with nearly equal sizes and different volumes: they must not group as identical.
- A part with a tilted, curved housing cut into it, and a helper that cuts two parts.
- A `bought` part and five unmapped materials.
- Derived parameters in `deg` beside ones in `mm`; a model that is long in X because of a cable.
- Parameter change and recompute on a curved model: the generator changes `lamp_height` 1500 → 1750 with `sagitta` 130 → 220; `bar_t` 50 → 38, `bar_w` 30 → 26, `groove_w` 16 → 12, `strip_w` 10 → 8, `light_inset` 30 → 60; `lean` 2 → -4 deg, `sagitta` → 80, `base_size` 220 → 260, `base_t` 65 → 55, `mortise_d` 30 → 25; `light_inset` → 5 with `groove_d` → 6 (bore tilts the other way); each back to the design. After every recompute: no object in error, every part one valid solid, no two parts overlapping by more than 0.001 mm³, the lowest point at Z = 0, and the wire bore opening into the groove, reaching the recess, missing the driver and staying inside the bar. All passed.

## Limits

- **Dimensions are estimates from the photo**, scaled from an assumed height of 1.5 m (the photo has no scale; the armchair suggests 1.4 to 1.5 m). The sagitta, lean, base proportions and the light's insets were read off the photo; the section, groove, profile, driver and lead sizes are plausible choices, not measured. This is a fixture, not a design.
- **Differs from the photo**: the photo shows no driver, wire route or lead slot; they are this model's choice. The lead is drawn straight along -X; in the photo it curves away to the left. The diffuser in the photo may stand slightly proud of the face or be wider; here it is flush, 13.6 mm wide on a 30 mm face. The bar's ends: the top is cut square to the arc, as the photo suggests; the foot cannot be seen in the photo.
- **Not modelled**: end caps for the channel, the hole in the channel's back over the wire bore, the strip's leads in the bore (part of the bought strip), screws for the driver, a cord grip, a cover over the recess, felt pads under the base, glue, finish. The laminations of the arc.
- **Not verified**: opening the file in FreeCAD's interface (visibility, colours; a headless save has none); that a 16 × 10 mm aluminium U-profile bends to a 2 m radius without kinking (it is a generous radius, but not checked); the lamp's stability (a 2.9 litre oak base, about 2 kg, under a 1.5 m arc whose top end is about 50 mm to +X of the base's centre and whose middle is about 130 mm to -X; not computed); electrical rating of the driver.
- The expected-result file pins the bridge's finished-size results for the four curved parts (above).

## Rebuilding

```
FREECAD_USER_HOME="$(mktemp -d)" CRAFTER_FIXTURE_OUT=/absolute/scratch/folder \
  /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/arc_lamp_build.py
# build.log in that folder must end with OK
```

`CRAFTER_BRIDGE_FREECAD` overrides where the generator finds `crafter_size.py` (default: `packages/bridge/freecad` relative to the generator). Running the script in place leaves a `__pycache__/` beside it (FreeCAD imports a `.py` script by its file name, spike S1); it is ignored by git, delete it. A rebuild was run from this folder on 24 December 2026: the expected-result file came out identical and the rebuilt model matched it in `import`. A rebuild is byte-different; replace the committed model only if the model changes, and update its hash in `packages/bridge/src/testing/fixtures.ts` with it.
