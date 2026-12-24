# Spike S2: finished size along the part

Result of spike S2 (guidelines section 13), roadmap task P0.5. Run and written on 24 December 2026. Last true on 24 December 2026.

**Verdict.** Yes. The method below reports all six ring segments of the hex pendant as 45.000 × 60.000 × 473.427 mm, equal to the model's own `seg_len` parameter (473.42722 mm) to better than 0.001 mm, against a target of 0.1 mm. The same code gives the expected blank for every other part of both fixtures, and the same size to 2 × 10⁻¹³ mm when a part is turned by random rotations. The fallback in guidelines section 13 (a per-part length axis set by the owner) is not needed to measure sizes. It is still needed for one decision the bridge cannot take: which of the three sizes runs with the grain (roadmap G6). One part, the LED strip, has a size that is correct as a box and useless as a cut size (3.3).

## 1. Question

As worded in guidelines section 13: can `import` report finished T × W × L along each part's own axes reliably?

For P0.5 this means: report, for every part, the smallest box that holds it in the part's own orientation, sorted ascending with the direction of each size, without calling any of them "length" (G6). Acceptance: all six ring segments 473.4 × 60 × 45 mm within 0.1 mm, as a test.

## 2. Method

**Machine and FreeCAD.** The owner's Mac, Apple silicon, macOS 26.7.3; FreeCAD 26.3.0 (build 20261203, OCCT 8.0.2), headless `freecadcmd`, empty `FREECAD_USER_HOME` per run. Fixtures copied to a scratch folder first; their hashes checked afterwards.

**Algorithm** (`packages/bridge/freecad/crafter_size.py`, called by the `import` job for every part and unlinked solid):

1. **Candidate frames**, in a fixed order:
   - for every ordered pair of distinct planar-face normals (a, b): the frame a, b made perpendicular to a, a × b (`planar-faces`);
   - for every planar normal alone: that normal and the principal axis of inertia most perpendicular to it (`planar-face-and-principal-axis`), which is what a cylinder needs: its two caps give one direction only;
   - the three principal axes of inertia (`principal-axes`), the only frame for a part with no planar face;
   - the global axes (`global-axes`).

   Normals are taken at the middle of each planar face's parameter range; two directions count as one when |a · b| > 1 − 10⁻⁹, and opposite normals are one direction.
2. **Ranking.** Each frame is scored by the volume of the box around a point set: the B-rep vertices plus points along every curved edge at 0.1 mm deflection. Exact for flat-faced parts, close for the rest, cheap.
3. **Exact box.** Every frame scoring within 1 % of the best is measured exactly: the shape is rotated so the frame lands on the global axes and OCCT's `optimalBoundingBox(useTriangulation=False, useShapeTolerance=False)` is taken from the exact geometry. The smallest exact volume wins; on a tie within 10⁻⁹ the earlier frame stays, so runs agree.
4. **Output.** The three extents sorted ascending; each axis with its sign fixed (largest component positive); the third axis is the cross product of the first two, so the set is right-handed. Plus the name of the rule that produced the winning frame.

**Comparison.** For every solid, the box in the frame of the principal axes alone, as the roadmap asked.

**Robustness.** Five parts (segments 1 and 2, canopy, a suspension cable, an LED profile) turned by 20 seeded random rotations each about random points; the finished size recomputed each time.

**To repeat**, from the repository root:

```
spikes/s2-finished-size/repeat.sh
```

It prints the tables in section 3. The acceptance test is in `packages/bridge/src/freecad.test.ts` ("S2: all six ring segments …") and runs with `pnpm test`.

## 3. Result

### 3.1 Hex pendant, all 28 parts

Sizes in mm. "Principal axes only" is the box in the frame of the principal axes of inertia, for comparison; it is not used.

| ID | Label | Axis-aligned box | Finished size | Method | Principal axes only | ms |
| --- | --- | --- | --- | --- | --- | --- |
| P-001 | Ring segment 1 | 473.4 × 60.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.3 × 64.1 × 473.4 | 4.3 |
| P-002 | Ring segment 2 | 271.4 × 410.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.4 × 64.1 × 473.4 | 3.6 |
| P-003 | Ring segment 3 | 271.4 × 410.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.4 × 64.1 × 473.4 | 3.5 |
| P-004 | Ring segment 4 | 473.4 × 60.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.4 × 64.1 × 473.4 | 3.5 |
| P-005 | Ring segment 5 | 271.4 × 410.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.4 × 64.1 × 473.4 | 3.6 |
| P-006 | Ring segment 6 | 271.4 × 410.0 × 45.0 | 45.000 × 60.000 × 473.427 | planar-faces | 50.4 × 64.1 × 473.4 | 3.5 |
| P-007 | Canopy | 230.9 × 200.0 × 30.0 | 30.000 × 200.000 × 230.940 | planar-faces | 30.0 × 200.0 × 230.9 | 1.8 |
| P-008 | LED profile 1 | 346.4 × 7.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-009 | LED profile 2 | 177.2 × 300.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-010 | LED profile 3 | 177.2 × 300.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-011 | LED profile 4 | 346.4 × 7.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-012 | LED profile 5 | 177.2 × 300.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-013 | LED profile 6 | 177.2 × 300.0 × 16.0 | 7.000 × 16.000 × 346.410 | planar-faces | 7.0 × 16.0 × 346.4 | 1.0 |
| P-014 | Diffuser 1 | 340.1 × 1.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-015 | Diffuser 2 | 170.9 × 294.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-016 | Diffuser 3 | 170.9 × 294.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-017 | Diffuser 4 | 340.1 × 1.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-018 | Diffuser 5 | 170.9 × 294.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-019 | Diffuser 6 | 170.9 × 294.5 × 13.0 | 1.500 × 13.000 × 340.059 | planar-faces | 1.5 × 13.0 × 340.1 | 0.5 |
| P-020 | LED strip | 689.4 × 597.0 × 10.0 | 10.000 × 597.000 × 689.356 | planar-faces | 10.0 × 636.9 × 683.5 | 1.8 |
| P-021 | Driver (placeholder) | 150.0 × 40.0 × 20.0 | 20.000 × 40.000 × 150.000 | planar-faces | 20.0 × 40.0 × 150.0 | 0.5 |
| P-022 | Suspension cable 1 | 1.5 × 251.4 × 585.1 | 1.500 × 1.500 × 635.720 | planar-face-and-principal-axis | 1.5 × 1.5 × 635.7 | 0.2 |
| P-023 | Suspension cable 2 | 217.9 × 126.5 × 585.1 | 1.500 × 1.500 × 635.720 | planar-face-and-principal-axis | 1.5 × 1.5 × 635.7 | 0.2 |
| P-024 | Suspension cable 3 | 217.9 × 126.5 × 585.1 | 1.500 × 1.500 × 635.720 | planar-face-and-principal-axis | 1.5 × 1.5 × 635.7 | 0.2 |
| P-025 | Cable gripper 1 | 10.0 × 10.0 × 14.0 | 10.000 × 10.000 × 14.000 | planar-face-and-principal-axis | 10.0 × 10.0 × 14.0 | 0.2 |
| P-026 | Cable gripper 2 | 10.0 × 10.0 × 14.0 | 10.000 × 10.000 × 14.000 | planar-face-and-principal-axis | 10.0 × 10.0 × 14.0 | 0.2 |
| P-027 | Cable gripper 3 | 10.0 × 10.0 × 14.0 | 10.000 × 10.000 × 14.000 | planar-face-and-principal-axis | 10.0 × 10.0 × 14.0 | 0.2 |
| P-028 | Feed cable | 4.0 × 255.7 × 597.6 | 4.000 × 4.000 × 647.086 | planar-face-and-principal-axis | 4.0 × 4.0 × 647.1 | 0.2 |

The script lists parts in document order (P-025 before P-022); here they are sorted.

**Timing.** 55 ms for all 28 parts, inside a whole `import` process of 0.30 s (open 98 ms, read and measure 108 ms, write 1.5 ms; three runs). Before the finished size was added, read took 82 ms.

**Robustness.** 20 random rotations each of segment 1, segment 2, the canopy, suspension cable 1 and LED profile 1: worst deviation of any size 3.4 × 10⁻¹³ mm.

**Cross-checks against the generator** (`fixtures/hex-pendant/generator/hex_build.py`). Segment blank: `seg_len = 2 × (ring_af / 2 + sec_w) × tan 30° = 473.427` mm. Suspension cable: `sqrt(584.5² + 250²) = 635.720` mm, its cylinder `Height` expression. Feed cable: `sqrt(596² + 252²) = 647.086` mm. Canopy: 200 mm across flats, 230.940 across corners. All equal.

### 3.2 Pinwheel lamp, six unlinked solids

| Object | Axis-aligned box | Finished size | Method | Principal axes only |
| --- | --- | --- | --- | --- |
| StoneBase | 320.0 × 320.0 × 60.0 | 60.000 × 320.000 × 320.000 | planar-faces | 60.0 × 320.0 × 320.0 |
| Plank1 | 140.0 × 22.0 × 1400.0 | 22.000 × 140.000 × 1400.000 | planar-faces | 22.0 × 140.0 × 1400.0 |
| Plank2 | 22.0 × 140.0 × 1400.0 | 22.000 × 140.000 × 1400.000 | planar-faces | 22.0 × 140.0 × 1400.0 |
| Plank3 | 140.0 × 22.0 × 1400.0 | 22.000 × 140.000 × 1400.000 | planar-faces | 22.0 × 140.0 × 1400.0 |
| Plank4 | 22.0 × 140.0 × 1400.0 | 22.000 × 140.000 × 1400.000 | planar-faces | 22.0 × 140.0 × 1400.0 |
| Globe | 220.0 × 220.0 × 220.0 | 220.000 × 220.000 × 220.000 | global-axes | 220.0 × 220.0 × 220.0 |

The globe has no planar face; every frame gives the same box, and the global axes won the tie.

### 3.3 Sizes that look wrong, for the owner to judge

- **P-020, LED strip: wrong as a cut size.** It is modelled as one closed hexagonal band, so its box is 10 × 597 × 689.4 mm, a footprint. The thing bought and cut is a flexible strip 2,068 mm long (`led_len`), 10 mm wide, 1.5 mm thick. No box can say that. Flexible or bent parts need their length from the model's parameters or from the owner; the cut list must not show a box for them. Proposal: a part flag "flexible, length from parameter" in the domain, not in the bridge.
- **P-022 to P-024 and P-028, cables: right for the model, not for buying.** 635.7 and 647.1 mm are the modelled lengths; the note says "cut over length and trim on site", so the cut list needs an allowance the bridge does not know.
- **P-008 to P-019, LED profiles and diffusers: plausible.** Mitred at both ends; the long size is the long point of the mitre (346.410 and 340.059 mm), which is the length to cut from stock.
- **P-007, canopy: plausible.** A hexagon's blank is across corners by across flats.
- **P-021, driver: a placeholder.** The size is the reserved space; it is not cut.

Every other size matches the generator exactly.

### 3.4 Principal axes alone

The roadmap expected principal axes to miss 0.1 mm on segment 1 "because of its cable hole". They miss by far more, and on all six segments, hole or not: 50.3 × 64.1 × 473.4 mm against 45 × 60 × 473.4. The cause is the finger joints, not the hole. The five finger layers alternate, so a segment's mass sits unevenly across its section and its principal axes are turned about 5.1° about the long axis (segment 1: first axis (0.0004, 0.0891, 0.9960), 5.11° from vertical). The long size is still right to 0.011 mm, because the turn is about that axis. The hole changes segment 1's numbers only in the second decimal (50.31 against 50.37). Principal axes are fine for parts that are symmetric in their section (all other parts here); as the frame for a jointed wooden part they are not.

### 3.5 Not covered

- Parts with no planar face other than a sphere: a bent tube, a lathe-turned shape, a carved B-spline surface. They fall back to the principal axes, whose limits 3.4 shows. Not in either fixture.
- Parts whose planar faces are all oblique to the blank's faces (a wedge cut from a board where no face of the board survives). The planar frames then do not contain the blank's frame. Not in either fixture.
- A part whose minimum-volume box is not its blank. A part bent into an L or a ring (P-020) has a box that is no use as a blank.
- PartDesign bodies, B-spline faces that happen to be flat (treated as not planar), and models saved by other CAD software.

## 4. Consequence

- **S2 is answered: yes.** `import` reports `finishedSize` for every part and unlinked solid: `sizesMm` ascending, `axes`, `method`. The test asserts all six segments at 45, 60 and 473.4 mm within 0.1 mm, and the long size equal to `seg_len` within 0.001 mm.
- **Which size is the length is decided in the domain** (G6). The fallback of guidelines section 13 becomes the normal path for the grain: the owner sets the grain axis per part, stored on `part`, choosing one of the three reported directions. A sensible default is the longest size, which is right for every wooden part in both fixtures.
- **The shape fingerprint now includes the sorted finished sizes**, rounded to 0.001 mm. It separates parts with equal volume, area and counts but different proportions, and it is independent of position and orientation (3.1: 10⁻¹³ mm under rotation). The fingerprint definition stays `v1`, since nothing has been stored with the earlier one.
- **Flexible and bent parts** (P-020) need a length that is not a box; proposed as a domain flag, outside the bridge.
- Guidelines section 13, row S2, and section 7.2 need updating; the wording is proposed to the main session with this change.
