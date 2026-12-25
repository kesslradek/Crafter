# Spike S7: a part sheet from the model's geometry alone

Result of spike S7, the gap the owner found after V1: a cut list gives blanks, not joints. Requirement FR-07 (Must): "Provide a drawing for every part that needs more than straight cuts, dimensioned from marked reference faces. Accepted when the part can be made from its own sheet alone." Run and written on 25 December 2026. Last true on 25 December 2026.

**Verdict.** Yes, for parts that are flat stacks: every face either square to the face side or standing square on it, with straight or angled sides and holes drilled square to the face side. For all three subjects (the hex pendant's finger-jointed ring segments 1 and 2, and a corner-halved beam of the square pendant), a sheet was drawn from the model's geometry with no human input. A script rebuilt each part from the numbers printed on its sheet and nothing else, and got the original back: every face located, the beams exactly, the ring segments to within 0.05 mm (the one-decimal rounding). The sheets are readable enough to mark out and cut from, but they are not yet what a good draughtsman would draw. The finger joint has to be read from the elevation and a table of corner points together. Curved parts (the arc lamp's bent bar, the twist lamp's blades) get no sheet at all: they need templates (FR-09). Three things the model does not hold are still missing before "made from its own sheet alone" is fully true: tolerances and fit, grain, and the owner's choice of reference faces.

## 1. Question

Can a part sheet that a carpenter could cut a joint from be generated from the FreeCAD model's geometry alone? Broken down as nine questions: views with hidden lines headless; what must be dimensioned (a face census); reference faces by rule, and what to do when the part has no square end; the sheet itself; completeness, measured and by rebuild; readability, judged by looking; where the method stops; whether hand-drawn TechDraw pages could be collected instead (spike S3); what a product version needs.

Guidelines section 13 assumed hand-drawn TechDraw sheets (S3: "Export from the desktop app with a macro"). This spike tests the other route: Crafter already finds each part's own frame (S2), so every flat face sits at some offset along one of its three directions and can be dimensioned from a marked reference.

## 2. Method

**Machine and software.** The owner's Mac, Apple silicon, macOS 26.7.3. FreeCAD 26.3.0 (build 20261203, OCCT 8.0.2), headless `freecadcmd` only, empty `FREECAD_USER_HOME` per run, hard timeout through `spikes/s1-bridge-on-macos/run_fc.py`. FreeCAD's bundled Python and standard library only. The sheet is drawn by plain Python 3 (standard library). PNGs were made by the installed Google Chrome, headless, with a throwaway profile. Nothing was installed or downloaded.

**Subjects.** Copies of the fixtures in a scratch folder; the fixtures were never opened in place.

| Subject | File | `CrafterId` | What it is |
| --- | --- | --- | --- |
| Ring segment 2 | `fixtures/hex-pendant/hex_pendant_test.FCStd` | `P-002` | 473.4 × 60 × 45 mm oak, five-finger joint at a 120° corner at each end, LED groove in the inner face. Segments 3 to 6 are the same piece |
| Ring segment 1 | same | `P-001` | The same plus a Ø5 cable entry hole from the top into the groove |
| Beam 1 | `fixtures/square-beam-pendant/square_beam_pendant_test.FCStd` | `P-001` | 1000 × 120 × 90 mm oak, corner halving at each end (one lap keeps the upper half, the other the lower), Ø11 bolt holes, a Ø32 counterbore, LED groove and wire channels in the underside, Ø8 feed entry bore. Chosen over beam 2 because it has every feature; beam 2 (`P-002`, the same less the entry bore) was run as well |

Also run, to see where the method stops: arc lamp `P-002` (the arc), twist lamp `P-002` (blade 1), wave shelf `P-030` (slat 30).

**Pipeline** (`spikes/s7-part-sheet/`, see its README):

1. `s7_extract.FCMacro` finds the part's frame with the bridge's own `crafter_size.py` (S2). It chooses the reference faces by rule (3.3) and moves the part into the sheet frame: x from the datum end, y from the face edge, z from the face side, all positive. It then classifies every face (3.2). If every face is square to z or stands on it, it slices the part between all its z levels and takes each slice's waste (blank section minus part section). The waste is split into cells, and the cells times slices are covered greedily, largest waste volume first, by a few prisms: the **cuts**. Holes (full cylinders square to the face side) are stated as holes, not as outlines. Views with hidden lines come from `TechDraw.projectEx`.
2. `s7_sheet.py` draws the A4 landscape SVG.
3. `s7_rebuild.FCMacro` parses the SVG's printed text (title block and table) and builds blank minus cuts minus holes. It compares the result with the part.

**To repeat**, from the repository root (under a minute):

```
spikes/s7-part-sheet/repeat.sh [--render]
```

A second full run produced byte-identical SVGs. Extraction takes 0.4 to 0.6 s per part, a rebuild 0.8 to 2.7 s.

## 3. Result

### 3.1 Views with hidden lines, headless (question 1)

**Yes.** `TechDraw.projectEx(shape, direction)` works in `freecadcmd` 26.3 without the interface and returns ten edge sets: visible and hidden, each split into sharp, smooth, seam, outline and iso lines. The sheets draw sharp and outline edges, with hidden ones dashed. Which side it looks from was checked with a box with a blind hole: from +Z the hole's top circle is visible. `TechDraw.projectToSVG` also works. There is no `Drawing` module in 26.3, and `Part.HLRBRep_Algo` does not exist (a `Part.HLRBRep` submodule does; not tried), so `projectEx` is the tool. The shape has to be copied with its placement baked in (`transformShape(m, True)`): `projectEx` ignored the placement of ring segment 2 and drew it in segment 1's position.

Convention: **first-angle projection**, the European norm, stated in the title block with the ISO symbol. The front view looks at the face edge with the part the way up it hangs. The view from above goes below it; the view from below goes above it. Each sheet uses whichever shows more cuts as visible: from above for the ring, from below for the beam, whose groove, channels and counterbore are in the underside. The ring gets a section A–A at mid-length. The beam gets two end details at 1:2. Each sheet has one pictorial, seen from the side that shows the two marked faces.

One defect had to be fixed after looking (3.6): when several layers project onto the same line, `projectEx` returns one hidden edge per layer. Drawn as dashes with different phases, the copies print as a solid line, and a hidden shoulder read as visible. The sheet script now merges collinear edges and drops hidden lines that lie under visible ones.

### 3.2 What must be dimensioned: the census (question 2)

Each face classified in the part's own frame. "Square to x" is a plane with its normal along x (one offset locates it). "Angled" is a plane at an angle but square to one axis (an angle and a position). Cylinders are holes or bosses.

| Part | Faces | Square to x / y / z | Angled (parallel to) | Cylinders | Other | Prismatic along x / y / z |
| --- | --- | --- | --- | --- | --- | --- |
| Ring segment 2, `P-002` | 30 | 0 / 5 / 12 | 13 (z) | 0 | 0 | no / no / **yes** |
| Ring segment 1, `P-001` | 31 | 0 / 5 / 12 | 13 (z) | Ø5.0 hole | 0 | no / no / **yes** |
| Beam 1, `P-001` | 29 | 8 / 8 / 9 | 0 | Ø11.0, Ø11.0, Ø32.0, Ø8.0 holes | 0 | no / no / **yes** |
| Beam 2, `P-002` | 28 | 8 / 8 / 9 | 0 | Ø11.0, Ø11.0, Ø32.0 holes | 0 | no / no / **yes** |
| Slat 30, wave shelf | 25 | 5 / 6 / 2 | 12 (z) | 0 | 0 | no / no / yes |
| Arc, arc lamp | 13 | 0 / 0 / 4 | 5 (z) | Ø4044.9 and Ø4064.9 hollow, Ø4144.9 convex (the bend); Ø8.0 hole **oblique** | 0 | no / no / no |
| Blade 1, twist lamp | 20 | 0 / 0 / 0 | 12 **compound** (square to no axis) | Ø12.0 hole oblique | 7 B-spline | no / no / no |

The ring segment's 13 angled faces are all vertical, and all lie at 30.0° from square (60° to the length) in two mirror directions. Ten are finger ends (five layers, two ends); three are ends of the groove where it turns the corner into the next segment. So one sliding bevel serves the whole part. Its z faces are the layer boundaries (9, 18, 27, 36 mm from the face side) and the groove's top and bottom (8, 25). The beam has no angled face: everything is square or a hole square to the face side.

"Prismatic along z" is the test the whole method rests on (3.7). Every face is either square to z, or a plane or cylinder standing square on the z faces. Then the part is a stack of flat prisms and can be stated as a blank minus cuts, each cut a plan outline taken through bands of z.

### 3.3 Reference faces (question 3)

**Rule.** For each of the blank's six faces: the area of the part's own faces that still lie in it after the joints are cut.

- **Face side**: of the four long faces, the one with the most surviving area. On a tie (within 0.5 %): the broader face, then fewer holes, then the one facing down in the fitting.
- **Face edge**: of the two long faces square to the face side, the one with more surviving area. On a tie: fewer holes, then the outside of the fitting.
- **Datum end**: the end with more surviving area. On a tie, the end that comes out on the left of the front view as the part hangs. If neither end keeps 5 % of its area, no end face survives the joints, and the datum is **the square end of the blank**.

Marked with the conventional marks: the face side loop with its tail to the face edge, the face edge's inverted V touching the face side arris, and a datum triangle at the datum end. The blank is drawn as a phantom line, so the datum end is visible even where no part face remains.

| Part | Face side | Face edge | Datum end |
| --- | --- | --- | --- |
| Ring segments 1 and 2 | Underside: 22,170 mm² of 28,406 (78 %), tied with the top, broken by "facing down" (segment 1's top loses 20 mm² to the hole) | Outer face: 15,069 mm² of 21,304 (71 %); the inner face keeps 58 % because of the groove | **No end face survives**: both ends are 0 mm². The blank's square end |
| Beams 1 and 2 | Top: 105,455 mm² of 120,000 (88 %); the underside keeps 77 % (groove, channels, counterbore) | Outer face, 79,200 mm²; the inner face is 100 mm² less (the wire channel's mouth), within the tie margin, broken toward the outside | Both ends keep 5,400 of 10,800 mm² (half each, one lap each): tie, the left end as hung |

**The hard case: the ring segment has no square end.** Both ends are fingered at 30° to square. The extreme points are arrises, not faces, and they lie on different layers at each end. The options I weighed:

- *The long point* (the tip on the inner arris): a line, not a face. It sits on layers 1, 3 and 5 at one end and on layers 2 and 4 at the other, and it is the first thing to bruise. A tape hooked on it measures from a different place on each layer.
- *A centre line*: the part is not symmetric. With five layers, three extend at one end and two at the other, so no mirror or turn maps it onto itself and a centre line marks nothing physical. Every ordinate would need a sign, and the half-lengths differ by layer.
- *Marking from the mating segment*, as box joints are often laid out: common practice, but then the part cannot be made from its own sheet (FR-07).
- **The blank's square end** (chosen). The cut list already gives the blank, 473.4 × 60 × 45, and its length is tip to tip. Cutting a square end is the most accurate operation in a workshop. Every line is then an ordinate from it: the joint lines cross the face edge at 34.6, 103.9, 369.5 and 438.8, and the far edge at 0, 57.7, 69.3, 404.1, 415.7 and 473.4. A tape or story stick can carry them. The cost is that the first cut removes the datum, so the sheet says "Mark out every line from the blank's square datum end before the first cut". Only the datum end has to be square and exact: every ordinate is measured from it, so the far end can be left long and cut to its lines.

The rule gives the beam's face side as its top, because the underside carries the groove, channels and counterbore. A woodworker might choose the underside, the face people see. Area is a reasonable default, not a judgement of show faces, so the owner must be able to overrule it (section 4).

### 3.4 The sheets (question 4)

![Ring segment 2, P-002](S7-part-sheets/hex-pendant-P-002-ring-segment-2.svg)

![Ring segment 1, P-001](S7-part-sheets/hex-pendant-P-001-ring-segment-1.svg)

![Beam 1, P-001](S7-part-sheets/square-beam-P-001-beam-1.svg)

Beam 2 (`P-002`): `S7-part-sheets/square-beam-P-002-beam-2.svg`.

Each sheet: A4 landscape, black lines on white, no area fills (the section is hatched with lines). It is true to scale when printed at 100 %: the ring at 1:2 with its section at 1:1, the beam at 1:10 with end details at 1:2. Each carries:

- the views of 3.1;
- **ordinate dimensions** from the marked references. x runs along both long arrises of the plan, from a "0" circle at the datum end. y runs at the side of the plan, from the face edge. z runs on the front view and the section, from the face side. Every figure stands at the end of its own extension line, jogged sideways when figures crowd;
- angles: 30.0° from square at each joint direction, drawn against a square construction line;
- holes, with centre lines, a tag (H1…) and their table row: diameter, centre x and y, z range, and "through" or "n deep from the top/underside";
- the overall length, and in the title block the blank L × W × T, scale, projection and "ALL DIMENSIONS IN MM";
- the part code and name, material, the marks' legend, and "Drawn from the model geometry by spike S7. Not checked";
- a "not stated by this sheet" note: tolerances and fits, grain, allowances, quantity and identical parts, finish, glue and fixings, order of work;
- a **cut table** ("remove from the blank"). Each cut has a letter shown on the plan, its z bands, its region (x and y ranges, or corner points x,y in order), and notes. The notes name the layers when the bands tile the thickness ("layers 2, 4") and which faces the cut reaches ("datum end, full width").

**The finger joint, without drowning the sheet.** The geometry did most of the work. The decomposition found that the joint is two layer types, not five layers, and wrote it as five cuts:

| Cut | Layers (z from the face side) | Region (x, y) | What it is |
| --- | --- | --- | --- |
| A | 2, 4 (9–18, 27–36) | 0,0 · 0,60 · 69.3,60 · 103.9,0 | Layers 2 and 4 cut back to the shoulder at the datum end |
| B | 1, 3, 5 | 0,0 · 0,60 · 34.6,0 | The end line of layers 1, 3, 5 at the datum end |
| C | 8–25 | 57.7,60 · 415.7,60 · 409.9,50 · 63.5,50 | The groove, 10 deep from the far edge, ends angled where it turns the corner |
| D | 1, 3, 5 | 404.1,60 · 473.4,60 · 473.4,0 · 369.5,0 | Layers 1, 3, 5 cut back to the shoulder at the far end |
| E | 2, 4 | 438.8,0 · 473.4,0 · 473.4,60 | The end line of layers 2 and 4 at the far end |

The view on the face edge shows the comb, numbered layer 1 to 5. Segment 1's sheet differs from segment 2's only by the row H1 (Ø5.0 at x 222.7, y 53.0, z 25.0–45.0, "20.0 deep from the top"), its ordinates 222.7 and 53.0, and the hole drawn hidden in the elevation. That is exactly what makes the two parts different. The beam's cuts are what a joiner would list: A the lap at the datum end (upper half off), E the lap at the far end (lower half off), C the groove, B and D the wire channels, H1 to H4 the counterbore and holes.

### 3.5 Completeness, measured (question 5)

**Located faces.** A face of the part counts as located when every point of it (mesh vertices and triangle centroids) lies within 0.08 mm of a surface of the solid rebuilt from the sheet. That is the 0.05 mm rounding of one decimal in each coordinate, plus margin.

**Rebuild.** `s7_rebuild.FCMacro` read only the SVG's printed text: the blank from the title block, and each table row's z bands, region and hole. It built blank minus cuts minus holes and compared the result with the part. A second rebuild from the unrounded extract data separates "the sheet rounds" from "the sheet leaves something out".

| Part | Cuts | Holes | Part volume mm³ | Rebuilt from the sheet mm³ | Symmetric difference | Faces located | Worst face offset | From unrounded data |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ring segment 2 | 5 | 0 | 939,753.0 | 939,745.2 | 94.5 mm³ (1.0 × 10⁻⁴) | **30 of 30** | 0.045 mm | 0.0 mm³, 30 of 30 |
| Ring segment 1 | 5 | 1 | 939,360.3 | 939,352.5 | 97.2 mm³ (1.0 × 10⁻⁴) | **31 of 31** | 0.045 mm | 0.0 mm³, 31 of 31 |
| Beam 1 | 5 | 4 | 9,334,336.8 | 9,334,336.8 | 0.0 mm³ | **29 of 29** | 0.004 mm | 0.0 mm³, 29 of 29 |
| Beam 2 | 5 | 3 | 9,338,358.0 | 9,338,358.0 | 0.0 mm³ | **28 of 28** | 0.004 mm | 0.0 mm³, 28 of 28 |
| Slat 30 (layout broken, 3.6) | 3 | 0 | 409,369.8 | 409,416.7 | 65.5 mm³ | 25 of 25 | 0.046 mm | 0.0 mm³, 25 of 25 |

Every rebuilt solid is one valid solid with the same face count as the part. **The sheets are sufficient: nothing is missing, and the only difference is the one-decimal rounding of the joint's corner points.** That is 0.045 mm at most, on angled lines whose ends are each rounded; the beams' figures are all exact to one decimal. (The beams' 0.004 mm is the chord sag of the hole meshes in the check, not the sheet.) Rounding across two mating parts can add to 0.1 mm. That is below what a knife line resolves, and the fit has to come from a tolerance anyway (FR-13).

What the rebuild does not prove: that a person reads the sheet the way the parser does. The parser is told what a table row means. Section 3.6 is the human half.

The first run reported 6 of the beam's faces as not located. The cause was the check, not the sheet: the middle of a face's parameter range fell inside the hole or notch that interrupts that face. Sampling only points on the face fixed it.

### 3.6 Readability, judged by looking (question 6)

Each SVG was rendered to PNG and read as a carpenter would, then changed and read again (three rounds on the ring and the beam). PNGs: `/private/tmp/claude-501/s/154848953203/scratchpad/s7/png/` (`hexP002.png`, `hexP001.png`, `beamP001.png`, `beamP002.png`, `waveP030.png`; scratch only, not committed).

**First round, faults found and fixed:**

- A hidden shoulder line printed solid (3.1).
- The plan's title sat over the ordinates 404.1/409.9/415.7, and "View on the face edge" ran off the sheet.
- The section's y figures ran into the table heading. The table's notes ran under the title block.
- On the beam, the cut letters A and E sat on the hole centres, and the notes ran off the right edge.
- No layer numbers: the table said "z 9.0–18.0, 27.0–36.0", which is correct but makes the reader count. It now says "layers 2, 4", and the elevation numbers the layers.

**Could I set a saw and a marking gauge from it?**

- *Ring segment.* Yes, with care. Gauge 9, 18, 27 and 36 from the face side; set a sliding bevel to 30° off square. On the face edge tick 34.6, 103.9, 369.5 and 438.8; on the far edge 57.7, 63.5 (groove floor), 69.3, 404.1, 409.9 and 415.7. The groove is 8 to 25 from the face side, its floor 50 from the face edge (10 deep). The elevation tells which layers stop where. What is still weak:
  - The plan from above shows only the top layer as solid. Cut A (layers 2 and 4) carries its letter on an area that is solid in that view. The reader must join the table's "layers 2, 4" to the elevation. One small plan per layer type would read better.
  - The joint lines' far-edge ends at 0 and 473.4 are the blank's corners. They are in the table and implied by the 30°, but carry no ordinate of their own.
  - The groove-end figures stand 2.9 mm apart on paper at 1:2. They are legible, but they are the most crowded on the sheet.
  - The table states regions as corner points (0,0 · 0,60 · 69.3,60 · 103.9,0). That is exact and is what the rebuild reads, but it is not how a joiner says it ("from 103.9 on the face edge to 69.3 on the far edge, square down to the datum end").
  - The pictorial is too small to show the fingers; it orients, nothing more.
- *Beam.* Yes. The laps are the clearest part of any sheet: x 0–120 and 880–1000, full width, upper or lower half. The holes are given by centre and depth. The channels' L shape can be read off the 1:2 detail (95/105 by 95/105/120). Weak:
  - The z figures appear only in the 1:10 elevation (45, 76, 78, 80, 90, jogged apart) and in the table, not in the details.
  - H1 and H2 are two rows where a joiner writes one: "Ø11 through, counterbored Ø32 × 14 from the underside". H3's "through" is correct, since it breaks into the channel, but terse.
  - The view from below puts the face edge at the top, so the y figures grow downwards. That is right for first angle, but needs a moment.
- *Slat 30, wave shelf.* **The layout failed.** It was the first part the layout rules had not been tuned on. They picked 1:10 for a 219 mm part that fits at 1:1. The detail frames overlap, and the table runs into the notes and title block. The geometry and the rebuild are right (3.5); the page is not readable. Kept as `S7-part-sheets/wave-shelf-P-030-slat-30-layout-failure.svg`, because it shows what the spike's layout is: fixed placements and two scale rules, not a layout engine.

Bottom line: the beam sheet is close to usable as it stands. The ring sheet is complete and can be worked from, but it asks more of the reader than a hand-drawn sheet would. The missing piece is presentation (per-layer views, joiner's wording), not information.

### 3.7 Where the method stops (question 7)

The method needs the part to be prismatic along the face-side normal (3.2). Outside that:

- **Arc lamp, the arc (`P-002`).** Its long faces are cylinders about the bend's axis: Ø4,044.9, Ø4,064.9 and Ø4,144.9 mm (radii 2,022.4, 2,032.4 and 2,072.4: the lit face, the groove floor and the outer face). Their centre is at x 732.4, y −1,885.7 in the part's frame, 1.9 m off the board. The face side keeps 27 % of the blank face and the face edge 0 %. The wire bore is an oblique Ø8 cylinder, square to no axis. An ordinate sheet could state "R 2022.4 about a centre 1.9 m away", and nobody can mark that. It needs a full-size template or a former drawing (FR-09); the laminator also needs the developed length, which is a parameter, not a face.
- **Twist lamp, blade 1 (`P-002`).** 7 B-spline faces, 12 planes square to no axis, an oblique hole. **No face of the blank survives at all** (face side 0 %), so there is no reference face to mark. Not a stack in any direction. This method has nothing to say about it: it needs a former, sections at stations, or CNC.
- **Wave shelf, slat 30.** It works, but only because the model draws the quarter ellipse as 12 straight segments: the sheet states 14 corner points and the rebuild is exact. A slat whose edge were a true spline would be classified "prismatic, but with a free-form outline", and ordinates cannot state that. Either way a joiner would want a full-size template of the curve rather than a table of points.
- **Not tested, but certain from the method:** a hole or mortise into an edge or end (a dowel into end grain, a cross bolt). The part is then no longer prismatic along the face-side normal, and the spike's decomposition refuses it. Real joinery has these. The product needs the same decomposition along each of the three axes, with the features assigned per axis; that was not built.

### 3.8 TechDraw pages headless (question 8, spike S3)

**Creating: yes. Exporting to SVG or PDF: no.** On 26.3, `freecadcmd` creates a `TechDraw::DrawPage` with the default A4 landscape template, a `DrawViewPart` of ring segment 2 at 1:2 and a `DrawViewDimension`. All recompute "Up-to-date"; the dimension reads 69.28 mm. `TechDraw.writeDXFPage` writes the page as DXF, dimension included (7,034 bytes: 10 `LINE`, 1 `DIMENSION`, 1 `TEXT`), and `writeDXFView` writes the view alone. `TechDraw.viewPartAsSvg` returns the view's lines as an SVG fragment, with no template and no dimensions. Page export to SVG and PDF lives only in `TechDrawGui`, and `import TechDrawGui` fails with "Cannot load Gui module in console application". So Crafter could collect a hand-drawn TechDraw page headless only as DXF, not as a printable SVG or PDF. That would need the interface, which the bridge never starts.

### 3.9 Not covered

- Mirror-image parts (left and right hands) and how they share or split a sheet.
- Parts prismatic along an axis other than the face-side normal; features along two or three axes in one part (3.7).
- Rounds and fillets (none in the subjects); the census would class them "other".
- Printing on paper: scale is true in the SVG (297 × 210 mm), but no printer was used.
- A layout that adapts: the spike places views by fixed rules, and the wave slat broke them.
- A human, other than the author, reading the sheets.

## 4. Consequence

**FR-07 can be met from geometry, for flat-stack parts, without TechDraw.** The S3 fallback (hand-drawn TechDraw, exported from the desktop app) cannot even be collected headless except as DXF, so a generated sheet is the better main route. The fallback stays for parts this method cannot state, alongside templates (FR-09).

What a product version needs, which the spike faked or skipped:

1. **Reference choice stored and overrulable.** Store per part, on `part` next to the grain axis (S2, G6): face side, face edge and datum end, each one of the six faces of the part's frame (±1st, ±2nd, ±3rd axis of the finished size). Default to the rule of 3.3, and keep the owner's choice across re-imports while the frame does not change. Also record whether the datum is the blank's end, because that changes the instruction to the maker.
2. **Tolerances and fit are not in the model** (FR-06, FR-11, FR-13). They are facts Crafter has to own: a joint record per place where parts meet, with fit class and glue or fixing; a general tolerance and limits on critical dimensions. The sheet prints them. Until they exist the sheet is a draft: the design system's `TitleBlock` has a `tolerance` field and a draft status `{ draft: true, incomplete }`, and `DraftMark` carries the sentence. That is where "tolerances not stated" belongs, not in a free note.
3. **Identical parts share a sheet.** The shape fingerprint (S2) already groups ring segments 2 to 6 and beams 2 to 4. One sheet per group, titled with every code ("make 5: P-002 … P-006"); the odd one (segment 1, beam 1) gets its own. Mirror pairs need a mirror-aware fingerprint (not tested).
4. **Joined to the cut list.** The sheet's blank is the cut list's blank (the same `finishedSize`), and its frame is the cut list's frame. The cut list row links to the sheet, and the sheet names its cut list. The sheet becomes one more page of the printed `Sheet` (`SheetHead`, `TitleBlock`, `Legend`, `PaperTable` for the cut table), with the drawing as an SVG figure inside it. Colours, type and spacing would come from tokens, not the spike's literal sizes; the `GrainMark` legend shows the grain once G6 is decided.
5. **The bridge job.** A `part-sheet` job (or a step of `import`) returns the frame, references, census, cuts, holes and the `projectEx` line sets as JSON, under the bridge contract (JSON in, JSON out, never stdout). The server stores nothing derived; the sheet is computed on request.
6. **Decomposition along all three axes**, so edge and end features (dowels, mortises, cross bores) are stated (3.7). Clear refusal for parts that are not stacks, pointing to templates (FR-09).
7. **Presentation**, which is where most of the work is: an adaptive layout (scale choice, details, label placement that cannot collide); one plan per layer type for finger joints; joiner's wording for cuts ("cut back to the shoulder at 103.9 / 69.3") and for counterbored holes; dimension text sizes from the design system.

**Rough effort.** Bridge job and the three-axis decomposition, with tests on all fixtures: about 1.5 to 2 weeks. Sheet renderer in the app, with the layout engine and print tests: 2 to 3 weeks, the uncertain part. Reference override, grouping and the cut-list link: about 1 week. Joint and tolerance records (FR-11, FR-13) are their own work, not counted here.

**Risks.**

- The layout is the risk: the spike's fixed placements broke on the first part they had not seen.
- The greedy cut cover gave natural cuts on these subjects but is not unique, and could produce odd regions on others.
- Rounding to one decimal is fine for wood; it must never be used for the fit.
- A human misreading a correct sheet is not measured by the rebuild.

**Proposed wording for guidelines section 13** (for the main session; this change does not edit the guidelines):

- New row **S7**: question "Can a part sheet a carpenter can cut a joint from be generated from the model's geometry alone (FR-07)?". Status "**Answered**, 25 December 2026: yes for parts that are a stack of flat prisms along the face-side normal (straight and angled sides, holes square to the face side). Sheets for ring segments 1 and 2 and beams 1 and 2 were drawn with no human input, and each part was rebuilt from its sheet's printed numbers alone: every face located, volume exact for the beams, within 0.05 mm (one-decimal rounding) for the finger joints. Reference faces by rule from surviving area; a part with no surviving end is dimensioned from the blank's square end. Not covered: curved and twisted parts (templates, FR-09), features along a second axis, an adaptive layout. Evidence: `docs/spikes/S7-part-sheet-from-geometry.md`". Fallback: "Hand-drawn TechDraw pages, collected as DXF (S3)".
- Row **S3**, status: "**Answered**, 25 December 2026, headless on 26.3: a TechDraw page, view and dimension can be created and recomputed, and `TechDraw.writeDXFPage` exports the page as DXF with its dimensions; SVG and PDF export need `TechDrawGui`, which does not load in `freecadcmd`. Evidence: `docs/spikes/S7-part-sheet-from-geometry.md` section 3.8". Fallback: "Generated sheets (S7); a TechDraw page only where a part is not a stack, collected as DXF or exported by hand".
