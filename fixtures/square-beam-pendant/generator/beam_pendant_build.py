"""Build the square beam pendant test fixture headless.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd beam_pendant_build.py
Writes square_beam_pendant_test.FCStd, square_beam_pendant_test.expected.json and build.log into the
folder. build.log must end with "OK". Do not rename this file to a Python module name (spike S1).

A hanging light from a reference photo the owner supplied, made buildable: a square frame of four
oak beams joined at the corners by corner halvings (angle halving joints, exposed), hung level from
one ceiling point by four stainless wire ropes, each sleeved in jute rope, with an LED strip in an
aluminium channel let into the underside of each beam near its inner edge. 39 parts:

  P-001..004  Beam 1..4       oak, one upper and one lower lap each (pinwheel), LED groove, wire
                              channels round the corners; beam 1 has the feed cable's entry bore
  P-005..008  Corner eye bolt the joint's bolt and the suspension point, one per corner
  P-009..012  Flange nut      under each corner, in a counterbore in the lower lap
  P-013..016  Wire rope       carries the load, ring to corner eye
  P-017..020  Jute rope       the visible line, laid round the wire rope, carries nothing
  P-021       Ring            the four wire ropes' upper loops hang on it
  P-022       Ceiling eye bolt through the canopy into the mounting plate
  P-023       Spacer tube     between canopy floor and mounting plate
  P-024       Mounting plate  steel bar fixed to the ceiling structure, takes the load
  P-025       Canopy          spun steel cup, covers plate and driver
  P-026..029  LED channel     aluminium U-profile in each groove
  P-030..033  Diffuser        opal strip in each channel's mouth, flush with the underside
  P-034..037  LED strip       one length per beam
  P-038       Driver          24 V constant-voltage driver in the canopy
  P-039       Feed cable      24 V twin flex from the canopy to beam 1, alongside the +X+Y line

Part workbench only (as the hex pendant): boxes, cylinders, one torus (the ring) and a hexagonal prism
per nut, combined by booleans. The eyes of the eye bolts are flat rings (two cylinders), not tori: see
eye_ring(). Every size and position is an expression on Params. The four beams are one construction
written once in the frame of beam 1 (the beam along X on the +Y side) and turned by 0, 90, 180 and
270 degrees clockwise seen from above; because the turns are multiples of 90 degrees every box stays
axis-aligned, and the turn is done on the expressions (x, y -> y, -x) instead of on a Placement, so
no box carries a rotation at all. Millimetres, Z up, the underside of the frame at Z = 0, the frame
centred on the Z axis, its sides along X and Y, the ceiling at the top of the canopy.

Corners are numbered clockwise from above: 0 at +X+Y, 1 at +X-Y, 2 at -X-Y, 3 at -X+Y. Beam k runs
from corner k-1 to corner k and keeps its lower half at corner k and its upper half at corner k-1.
"""
import json
import math
import os
import re
import sys
import traceback

sys.dont_write_bytecode = True  # nothing imported below may leave __pycache__ behind

import FreeCAD as App
import Part

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
NAME = "square_beam_pendant_test"
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


# Name, value, what it sets. Values are estimates from the photo and choices for a buildable fitting.
PARAMS = [
    ("frame_size", "1000 mm", "Frame: outer size, square, along X and Y; also each beam's length"),
    ("beam_w", "120 mm", "Beam: width in plan, inner face to outer face"),
    ("beam_h", "90 mm", "Beam: height; each lap of a corner halving is half of it"),
    ("drop", "900 mm", "Hanging: ceiling to the top face of the frame"),
    ("groove_w", "16 mm", "LED groove in the underside: width; also the LED channel's outer width"),
    ("groove_d", "12 mm", "LED groove: depth; also the LED channel's outer depth"),
    ("groove_in", "20 mm", "LED groove: distance from the beam's inner face to the groove's centre line"),
    ("groove_stop", "15 mm", "LED groove: how far each end stops short of the corner laps"),
    ("link_w", "10 mm", "Wire channel routed in the underside round each corner, groove end to groove end: width"),
    ("link_d", "10 mm", "Wire channel round each corner: depth"),
    ("prof_wall", "1.2 mm", "LED channel: wall thickness"),
    ("diff_t", "1.5 mm", "Diffuser: thickness"),
    ("strip_w", "10 mm", "LED strip: width"),
    ("strip_t", "1.5 mm", "LED strip: thickness"),
    ("strip_end", "10 mm", "LED strip: distance from each end of its channel (end caps and leads)"),
    ("bolt_d", "10 mm", "Eye bolts (corners and ceiling): shank diameter, M10"),
    ("hole_d", "11 mm", "Bolt holes through the laps and the canopy floor: diameter"),
    ("collar_d", "25 mm", "Eye bolts: collar diameter"),
    ("collar_h", "8 mm", "Eye bolts: collar height"),
    ("eye_id", "25 mm", "Eye bolts: inside diameter of the eye"),
    ("eye_t", "10 mm", "Eye bolts: section diameter of the eye"),
    ("nut_af", "17 mm", "Flange nut under each corner: size across flats"),
    ("nut_h", "10 mm", "Flange nut: height including the flange"),
    ("flange_d", "22 mm", "Flange nut: flange diameter"),
    ("flange_t", "2 mm", "Flange nut: flange thickness"),
    ("cb_d", "32 mm", "Counterbore for the nut under each corner: diameter"),
    ("cb_h", "14 mm", "Counterbore for the nut: depth from the underside"),
    ("entry_d", "8 mm", "Feed cable entry bore, top face of beam 1 down to the wire channel: diameter"),
    ("wire_d", "3 mm", "Wire rope: diameter (stainless 7x19)"),
    ("rope_d", "16 mm", "Jute rope round each wire rope: diameter"),
    ("rope_core_d", "4 mm", "Jute rope: the core space the wire rope lies in, diameter"),
    ("loop_gap", "15 mm", "Suspension lines: the straight wire stops this far short of each eye and of the ring (thimble and ferrule)"),
    ("loop_extra", "120 mm", "Wire rope: extra length at each end for the thimble loop and ferrule"),
    ("rope_off_b", "30 mm", "Jute rope: its lower end, measured along the line above the wire's lower end"),
    ("rope_off_t", "40 mm", "Jute rope: its upper end, measured along the line below the wire's upper end"),
    ("hook_r", "12 mm", "Suspension lines: horizontal distance of each line's upper end from the centre (the thimbles side by side on the ring)"),
    ("ring_id", "50 mm", "Ring: inside diameter"),
    ("ring_t", "8 mm", "Ring: wire diameter"),
    ("canopy_d", "220 mm", "Canopy: outer diameter"),
    ("canopy_h", "50 mm", "Canopy: height, ceiling to its floor"),
    ("canopy_t", "1.5 mm", "Canopy: wall thickness"),
    ("plate_l", "180 mm", "Mounting plate: length (along X)"),
    ("plate_w", "40 mm", "Mounting plate: width"),
    ("plate_t", "10 mm", "Mounting plate: thickness; the ceiling eye bolt screws into it"),
    ("anchor_d", "9 mm", "Mounting plate: holes for the two ceiling anchors, diameter"),
    ("anchor_pitch", "140 mm", "Mounting plate: distance between the two anchor holes"),
    ("spacer_d", "18 mm", "Spacer tube between canopy floor and mounting plate: outer diameter"),
    ("driver_l", "150 mm", "Driver: length (along X)"),
    ("driver_w", "42 mm", "Driver: width"),
    ("driver_h", "30 mm", "Driver: height"),
    ("driver_gap", "5 mm", "Driver: clearance from the spacer tube"),
    ("feed_d", "6 mm", "Feed cable: diameter"),
    ("feed_off", "50 mm", "Feed cable: Y of its cable gland in the canopy floor (its X follows, so it runs parallel to the +X+Y line)"),
    ("gland_d", "12.5 mm", "Canopy floor: hole for the feed cable's gland, diameter"),
    ("feed_extra", "300 mm", "Feed cable: extra length inside the canopy to the driver and down the entry bore"),
    # derived
    ("in_half", "=frame_size / 2 - beam_w", "Derived: centre to the frame's inner faces; also where each lap's shoulder is"),
    ("corner_c", "=frame_size / 2 - beam_w / 2", "Derived: centre to the corner bolts, along X and along Y"),
    ("lap_h", "=beam_h / 2", "Derived: height of the joint plane of each corner halving"),
    ("groove_end", "=in_half - groove_stop", "Derived: centre to each end of a groove, along the beam"),
    ("groove_y", "=in_half + groove_in", "Derived: centre to a groove's centre line, across the beam"),
    ("chan_len", "=2 * groove_end", "Derived: LED channel and diffuser cut length, one per beam"),
    ("strip_len", "=chan_len - 2 * strip_end", "Derived: LED strip cut length, one per beam"),
    ("entry_x", "=in_half - groove_stop / 2", "Derived: X of the feed cable entry bore in beam 1, between the groove's end and the lap"),
    ("eye_mid_r", "=(eye_id + eye_t) / 2", "Derived: radius of an eye's centre line"),
    ("ring_mid_r", "=(ring_id + ring_t) / 2", "Derived: radius of the ring's centre line"),
    ("ceil_z", "=beam_h + drop", "Derived: height of the ceiling above the frame's underside"),
    ("canopy_z", "=ceil_z - canopy_h", "Derived: height of the canopy's underside"),
    ("ceye_z", "=canopy_z - collar_h - eye_mid_r", "Derived: height of the ceiling eye's centre"),
    ("ring_z", "=ceye_z - eye_id / 2 - sqrt((ring_mid_r - ring_t / 2) ^ 2 - (eye_t / 2) ^ 2)", "Derived: height of the ring's centre, the ring resting on both edges of the ceiling eye's bore"),
    ("line_top_z", "=ring_z - ring_mid_r - ring_t / 2 - loop_gap", "Derived: height of each wire rope's upper end"),
    ("line_bot_z", "=beam_h + collar_h + 2 * eye_mid_r + eye_t / 2 + loop_gap", "Derived: height of each wire rope's lower end, above a corner eye"),
    ("line_run", "=corner_c * sqrt(2) - hook_r", "Derived: horizontal run of each suspension line, along the diagonal"),
    ("line_rise", "=line_top_z - line_bot_z", "Derived: vertical rise of each suspension line"),
    ("line_len", "=sqrt(line_run ^ 2 + line_rise ^ 2)", "Derived: straight length of each wire rope between its loops"),
    ("line_angle", "=atan(line_run / line_rise)", "Derived: angle of each suspension line from vertical"),
    ("wire_cut_len", "=line_len + 2 * loop_extra", "Derived: wire rope cut length, loops included, one per line"),
    ("rope_len", "=line_len - rope_off_b - rope_off_t", "Derived: jute rope length, one per line"),
    ("feed_top_x", "=entry_x - groove_y + feed_off", "Derived: X of the feed cable's gland in the canopy floor"),
    ("feed_run", "=(groove_y - feed_off) * sqrt(2)", "Derived: horizontal run of the feed cable, parallel to the +X+Y diagonal"),
    ("feed_rise", "=canopy_z - beam_h - feed_d", "Derived: vertical rise of the feed cable"),
    ("feed_len", "=sqrt(feed_run ^ 2 + feed_rise ^ 2)", "Derived: straight length of the feed cable, canopy to beam 1"),
    ("feed_angle", "=atan(feed_run / feed_rise)", "Derived: angle of the feed cable from vertical"),
    ("feed_cut_len", "=feed_len + feed_extra", "Derived: feed cable cut length"),
]


def params_sheet(doc):
    """The Params sheet: name in column A, value in B with an alias, comment in C (guidelines 7.1)."""
    sheet = doc.addObject("Spreadsheet::Sheet", "Params")
    sheet.Label = "Params"
    sheet.set("A1", "Name")
    sheet.set("B1", "Value")
    sheet.set("C1", "What it sets")
    for row, (alias, value, comment) in enumerate(PARAMS, 2):
        sheet.set(f"A{row}", alias)
        sheet.set(f"B{row}", value if value.startswith("=") else "=" + value)
        sheet.setAlias(f"B{row}", alias)
        sheet.set(f"C{row}", comment)
    sheet.setStyle("A1:C1", "bold")
    sheet.setColumnWidth("A", 120)
    sheet.setColumnWidth("C", 520)
    return sheet


def p(alias):
    """An expression reading one parameter."""
    return "Params." + alias


def neg(expr):
    """The negative of an expression, without stacking signs: -(e) and -Params.x lose their minus."""
    if re.fullmatch(r"-Params\.\w+", expr):
        return expr[1:]
    if expr.startswith("-(") and expr.endswith(")") and _balanced(expr[2:-1]):
        return expr[2:-1]
    return f"-({expr})"


def _balanced(expr):
    """True when every bracket in expr closes inside it, in order."""
    depth = 0
    for ch in expr:
        depth += {"(": 1, ")": -1}.get(ch, 0)
        if depth < 0:
            return False
    return depth == 0


def turn_ranges(k, xr, yr):
    """Ranges given in beam 1's frame, turned clockwise (seen from above) by k * 90 deg: (x, y) -> (y, -x)."""
    for _ in range(k):
        xr, yr = yr, (neg(xr[1]), neg(xr[0]))
    return xr, yr


def turn_point(k, x, y):
    """A point given in beam 1's frame, turned clockwise by k * 90 deg."""
    for _ in range(k):
        x, y = y, neg(x)
    return x, y


def turn_signs(k):
    """The diagonal (sx, sy) of corner k: corner 0 is +X+Y, then clockwise."""
    sx, sy = 1, 1
    for _ in range(k):
        sx, sy = sy, -sx
    return sx, sy


def signed(sign, expr):
    """expr or its negative."""
    return expr if sign > 0 else neg(expr)


def ex(obj, **expressions):
    """Bind properties to expressions; a double underscore stands for a dot (Placement__Base__x)."""
    for prop, expression in expressions.items():
        obj.setExpression(prop.replace("__", "."), expression)
    return obj


def box(doc, name, label, xr, yr, zr):
    """An axis-aligned Part box spanning three ranges of expressions (low, high)."""
    obj = doc.addObject("Part::Box", name)
    obj.Label = label
    ex(obj, Length=f"{xr[1]} - ({xr[0]})", Width=f"{yr[1]} - ({yr[0]})",
       Height=zr[1] if zr[0] == "0" else f"{zr[1]} - ({zr[0]})", Placement__Base__x=xr[0], Placement__Base__y=yr[0])
    if zr[0] != "0":
        ex(obj, Placement__Base__z=zr[0])
    return obj


def vcyl(doc, name, label, x, y, z, radius, height):
    """A vertical cylinder standing on (x, y, z)."""
    obj = doc.addObject("Part::Cylinder", name)
    obj.Label = label
    ex(obj, Radius=radius, Height=height, Placement__Base__x=x, Placement__Base__y=y)
    if z != "0":
        ex(obj, Placement__Base__z=z)
    return obj


def tilted_cyl(doc, name, label, sx, sy, x, y, z, radius, height, angle):
    """A cylinder from (x, y, z) leaning by angle from vertical towards the centre, along diagonal (-sx, -sy)."""
    obj = doc.addObject("Part::Cylinder", name)
    obj.Label = label
    obj.Placement = App.Placement(V(), App.Rotation(V(sy, -sx, 0), 30))
    return ex(obj, Radius=radius, Height=height, Placement__Rotation__Angle=angle,
              Placement__Base__x=x, Placement__Base__y=y, Placement__Base__z=z)


def torus(doc, name, label, axis_rotation, x, y, z, major, minor):
    """A torus with its axis turned by axis_rotation (a fixed App.Rotation), centred on (x, y, z)."""
    obj = doc.addObject("Part::Torus", name)
    obj.Label = label
    obj.Placement = App.Placement(V(), axis_rotation)
    ex(obj, Radius1=major, Radius2=minor, Placement__Base__z=z)
    if x != "0":
        ex(obj, Placement__Base__x=x)
    if y != "0":
        ex(obj, Placement__Base__y=y)
    return obj


def eye_ring(doc, name, label, rotation, axis_signs, per_axis, x, y, z):
    """The eye of an eye bolt: a flat ring (eye_id inside, eye_t section, square) centred on (x, y, z).

    rotation turns the cylinders' Z onto the eye's horizontal axis; that axis is (sign_x, sign_y) * per_axis
    in X and Y (per_axis "/ sqrt(2)" for a diagonal, "" for a main axis). Each cylinder is set back by half
    its height along the axis, so the ring is centred on the point. Modelled square in section, not round:
    a torus fused to the collar gave volumes that differed between the four corners by 0.6 mm3 and broke
    into several solids after a parameter change.
    """
    def set_back(base, sign, half):
        if sign == 0:
            return base
        term = f"({half}){per_axis}"
        if base == "0":
            return f"-{term}" if sign > 0 else term
        return f"{base} {'-' if sign > 0 else '+'} {term}"
    rings = []
    for suffix, radius, height, half in (("Outer", "Params.eye_id / 2 + Params.eye_t", p("eye_t"), "Params.eye_t / 2"),
                                         ("Hole", "Params.eye_id / 2", "Params.eye_t + 2 mm", "Params.eye_t / 2 + 1 mm")):
        cyl = doc.addObject("Part::Cylinder", name + suffix)
        cyl.Label = label + (" outside" if suffix == "Outer" else " hole cutter")
        cyl.Placement = App.Placement(V(), rotation)
        bx, by = set_back(x, axis_signs[0], half), set_back(y, axis_signs[1], half)
        ex(cyl, Radius=radius, Height=height, Placement__Base__z=z)
        if bx != "0":
            ex(cyl, Placement__Base__x=bx)
        if by != "0":
            ex(cyl, Placement__Base__y=by)
        rings.append(cyl)
    return boolean(doc, "Part::Cut", name, label, *rings, refine=False)


def boolean(doc, kind, name, label, *shapes, refine=True):
    """Part::Cut (base, tool), Part::MultiFuse or Part::MultiCommon (list)."""
    obj = doc.addObject(kind, name)
    obj.Label = label
    if kind == "Part::Cut":
        obj.Base, obj.Tool = shapes
    else:
        obj.Shapes = list(shapes)
    obj.Refine = refine
    return obj


PARTS = []


def part(obj, label, layer, material, kind, note):
    """Make obj a part: a readable label and the five Crafter properties, declared as hex_build.py does."""
    obj.Label = label
    crafter_id = f"P-{len(PARTS) + 1:03d}"
    for prop, value, doc in (
        ("CrafterId", crafter_id, "Permanent part ID. Never reuse or renumber."),
        ("CrafterLayer", layer, "Crafter layer"),
        ("CrafterMaterial", material, "Material"),
        ("CrafterKind", kind, "part or placeholder"),
        ("CrafterNote", note, "Note shown with the part"),
    ):
        obj.addProperty("App::PropertyString", prop, "Crafter", doc)
        setattr(obj, prop, value)
    PARTS.append(obj)
    return obj


CORNER_NAMES = ["+X+Y", "+X-Y", "-X-Y", "-X+Y"]
BEAM_SIDES = ["+Y", "+X", "-Y", "-X"]

# Expressions in beam 1's frame (beam along X on the +Y side).
A, H, S2 = p("in_half"), p("beam_h"), "Params.frame_size / 2"
C, GY, GE = p("corner_c"), p("groove_y"), p("groove_end")
OVER = " + 1 mm"  # cutters run 1 mm past the faces they open, so no face of a cutter lies on a face of the part


def build():
    """Build the document; returns it."""
    doc = App.newDocument("SquareBeamPendant")
    doc.Label = "Square beam pendant test"
    doc.Comment = ("Crafter test fixture: a square frame of four oak beams with exposed corner halvings, hung from "
                   "one ceiling point by four wire ropes sleeved in jute, LED strips under each beam. "
                   "All dimensions are in the Params sheet.")
    params_sheet(doc)
    doc.recompute()

    # ---- corner helpers, each in the frame of the beam that keeps its lower half at that corner, then turned
    holes, counterbores, links = [], [], []
    for j in range(4):
        cx, cy = turn_point(j, C, C)
        n = CORNER_NAMES[j]
        holes.append(vcyl(doc, f"BoltHole{j}", f"Corner {n} bolt hole cutter", cx, cy, "-1 mm",
                          "Params.hole_d / 2", f"{H} + 2 mm"))
        counterbores.append(vcyl(doc, f"Counterbore{j}", f"Corner {n} nut counterbore cutter", cx, cy, "-1 mm",
                                 "Params.cb_d / 2", "Params.cb_h + 1 mm"))
        # The wire channel: along the lower-lap beam's groove line into its lap, then along the other beam's
        # groove line back out over the joint line to that beam's groove end.
        lw = "Params.link_w / 2"
        xa, ya = turn_ranges(j, (f"{GE} - 1 mm", f"{GY} + {lw}"), (f"{GY} - {lw}", f"{GY} + {lw}"))
        xb, yb = turn_ranges(j, (f"{GY} - {lw}", f"{GY} + {lw}"), (f"{GE} - 1 mm", f"{GY} + {lw}"))
        leg_a = box(doc, f"LinkA{j}", f"Corner {n} wire channel, first leg", xa, ya, ("-1 mm", p("link_d")))
        leg_b = box(doc, f"LinkB{j}", f"Corner {n} wire channel, second leg", xb, yb, ("-1 mm", p("link_d")))
        links.append((leg_a, leg_b))

    # ---- the four beams: blank, two laps, groove, the wire channels and bolt holes of both its corners,
    # the counterbore at its lower-lap corner; beam 1 also the feed entry bore
    beams = []
    for k in range(4):
        side = BEAM_SIDES[k]
        lo, hi = k, (k + 3) % 4  # the corner where this beam keeps its lower half, and its upper half
        bx, by = turn_ranges(k, (neg(S2), S2), (A, S2))
        blank = box(doc, f"Beam{k + 1}Blank", f"Beam {k + 1} blank", bx, by, ("0", H))
        ux, uy = turn_ranges(k, (A, S2 + OVER), (f"{A} - 1 mm", S2 + OVER))
        upper = box(doc, f"Beam{k + 1}LapUpper", f"Beam {k + 1} lap cutter at corner {CORNER_NAMES[lo]} (upper half)",
                    ux, uy, (p("lap_h"), H + OVER))
        lx, ly = turn_ranges(k, (f"-({S2}) - 1 mm", neg(A)), (f"{A} - 1 mm", S2 + OVER))
        lower = box(doc, f"Beam{k + 1}LapLower", f"Beam {k + 1} lap cutter at corner {CORNER_NAMES[hi]} (lower half)",
                    lx, ly, ("-1 mm", p("lap_h")))
        gx, gy = turn_ranges(k, (neg(GE), GE), (f"{GY} - Params.groove_w / 2", f"{GY} + Params.groove_w / 2"))
        groove = box(doc, f"Beam{k + 1}Groove", f"Beam {k + 1} LED groove cutter", gx, gy, ("-1 mm", p("groove_d")))
        tools = [upper, lower, groove, *links[lo], *links[hi], holes[lo], holes[hi], counterbores[lo]]
        if k == 0:
            ex_, ey_ = p("entry_x"), GY
            tools.append(vcyl(doc, "EntryBore", "Feed cable entry bore cutter", ex_, ey_, "Params.link_d - 1 mm",
                              "Params.entry_d / 2", f"{H} - Params.link_d + 2 mm"))
        fused = boolean(doc, "Part::MultiFuse", f"Beam{k + 1}Cuts", f"Beam {k + 1} cutters", *tools, refine=False)
        beam = boolean(doc, "Part::Cut", f"Beam{k + 1}", f"Beam {k + 1}", blank, fused)
        beams.append(beam)
    for k, beam in enumerate(beams):
        lo, hi = CORNER_NAMES[k], CORNER_NAMES[(k + 3) % 4]
        note = (f"Oak beam, {BEAM_SIDES[k]} side. Corner halvings: keeps its lower half at corner {lo} (counterbore "
                f"for the nut underneath), its upper half at corner {hi}; glue the laps and bolt each corner with its "
                "eye bolt. LED groove in the underside near the inner face; wire channels round both corners.")
        if k == 0:
            note += " Feed cable entry bore from the top, next to corner +X+Y."
        part(beam, f"Beam {k + 1} ({BEAM_SIDES[k]} side{', feed entry' if k == 0 else ''})", "wood",
             "Oak, European", "made", note)

    # ---- corner hardware: eye bolt through both laps, flange nut in the counterbore under the lower lap
    bolts, nuts = [], []
    for j in range(4):
        sx, sy = turn_signs(j)
        cx, cy = turn_point(j, C, C)
        n = CORNER_NAMES[j]
        # The shank ends inside the collar, so no face of it lies on the collar's top where the eye meets it.
        shank = vcyl(doc, f"CornerShank{j}", f"Corner {n} eye bolt shank", cx, cy, "Params.cb_h - Params.nut_h",
                     "Params.bolt_d / 2", f"{H} + Params.collar_h / 2 - Params.cb_h + Params.nut_h")
        collar = vcyl(doc, f"CornerCollar{j}", f"Corner {n} eye bolt collar", cx, cy, H,
                      "Params.collar_d / 2", p("collar_h"))
        eye = eye_ring(doc, f"CornerEye{j}", f"Corner {n} eye bolt eye", App.Rotation(V(sx, sy, 0), 90),
                       (sy, -sx), " / sqrt(2)", cx, cy, f"{H} + Params.collar_h + Params.eye_mid_r")
        bolts.append(boolean(doc, "Part::MultiFuse", f"CornerEyeBolt{j}", f"Corner {n} eye bolt", shank, collar, eye))
        flange = vcyl(doc, f"NutFlange{j}", f"Corner {n} nut flange", cx, cy, "Params.cb_h - Params.flange_t",
                      "Params.flange_d / 2", p("flange_t"))
        hexa = doc.addObject("Part::Prism", f"NutHex{j}")
        hexa.Label = f"Corner {n} nut hexagon"
        hexa.Polygon = 6
        ex(hexa, Circumradius="Params.nut_af / sqrt(3)", Height=p("nut_h"), Placement__Base__x=cx,
           Placement__Base__y=cy, Placement__Base__z="Params.cb_h - Params.nut_h")
        body = boolean(doc, "Part::MultiFuse", f"NutBody{j}", f"Corner {n} nut body", flange, hexa)
        thread = vcyl(doc, f"NutThread{j}", f"Corner {n} nut thread cutter", cx, cy, "Params.cb_h - Params.nut_h - 1 mm",
                      "Params.bolt_d / 2", "Params.nut_h + 2 mm")
        nuts.append(boolean(doc, "Part::Cut", f"FlangeNut{j}", f"Corner {n} flange nut", body, thread))
    for j, bolt in enumerate(bolts):
        part(bolt, f"Corner eye bolt {CORNER_NAMES[j]}", "base", "Stainless steel A4, forged collar eye bolt M10, long shank",
             "bought", "Through both laps of the corner: clamps the glued halving and carries the suspension line. "
             "Turn the eye to face the centre before tightening the nut.")
    for j, nut in enumerate(nuts):
        part(nut, f"Flange nut {CORNER_NAMES[j]}", "base", "Stainless steel A4, flange nut M10 (DIN 6923)", "bought",
             "In the counterbore under the lower lap; the corner hangs on its flange. Lock with thread-locking compound.")

    # ---- suspension lines: wire rope from the ring to each corner eye, jute rope laid round it
    wires, ropes = [], []
    ang = p("line_angle")
    for j in range(4):
        sx, sy = turn_signs(j)
        n = CORNER_NAMES[j]
        wires.append(tilted_cyl(doc, f"WireRope{j}", f"Wire rope {n}", sx, sy, signed(sx, C), signed(sy, C),
                                p("line_bot_z"), "Params.wire_d / 2", p("line_len"), ang))
        along = lambda off: (signed(sx, f"{C} - ({off}) * sin({ang}) / sqrt(2)"),
                             signed(sy, f"{C} - ({off}) * sin({ang}) / sqrt(2)"),
                             f"Params.line_bot_z + ({off}) * cos({ang})")
        outer = tilted_cyl(doc, f"JuteOuter{j}", f"Jute rope {n} outside", sx, sy, *along(p("rope_off_b")),
                           "Params.rope_d / 2", p("rope_len"), ang)
        core = tilted_cyl(doc, f"JuteCore{j}", f"Jute rope {n} core cutter", sx, sy, *along("Params.rope_off_b - 1 mm"),
                          "Params.rope_core_d / 2", "Params.rope_len + 2 mm", ang)
        ropes.append(boolean(doc, "Part::Cut", f"JuteRope{j}", f"Jute rope {n}", outer, core, refine=False))
    for j, wire in enumerate(wires):
        part(wire, f"Wire rope {CORNER_NAMES[j]}", "base", "Stainless steel wire rope A4, 3 mm 7x19", "made",
             "Carries the load. Cut to wire_cut_len; a thimble loop and a pressed ferrule at each end, the top loop "
             "on the ring, the bottom loop on the corner eye. Equal lengths keep the frame level.")
    for j, rope in enumerate(ropes):
        part(rope, f"Jute rope {CORNER_NAMES[j]}", "base", "Jute rope, three-strand, 16 mm", "made",
             "Decorative only, carries no load: cut to rope_len, open the lay and lay the wire rope into its core, "
             "whip both ends tight round the wire.")

    # ---- ceiling: mounting plate, spacer, canopy, ceiling eye bolt, ring
    ring = torus(doc, "Ring", "Ring", App.Rotation(V(0, 1, 0), 90), "0", "0", p("ring_z"), p("ring_mid_r"),
                 "Params.ring_t / 2")
    c_shank = vcyl(doc, "CeilingShank", "Ceiling eye bolt shank", "0", "0", "Params.canopy_z - Params.collar_h / 2",
                   "Params.bolt_d / 2", "Params.canopy_h + Params.collar_h / 2")
    c_collar = vcyl(doc, "CeilingCollar", "Ceiling eye bolt collar", "0", "0", "Params.canopy_z - Params.collar_h",
                    "Params.collar_d / 2", p("collar_h"))
    c_eye = eye_ring(doc, "CeilingEye", "Ceiling eye bolt eye", App.Rotation(V(1, 0, 0), 90), (0, -1), "", "0", "0",
                     p("ceye_z"))
    c_bolt = boolean(doc, "Part::MultiFuse", "CeilingEyeBolt", "Ceiling eye bolt", c_shank, c_collar, c_eye)
    sp_out = vcyl(doc, "SpacerOuter", "Spacer tube outside", "0", "0", "Params.canopy_z + Params.canopy_t",
                  "Params.spacer_d / 2", "Params.canopy_h - Params.canopy_t - Params.plate_t")
    sp_in = vcyl(doc, "SpacerBore", "Spacer tube bore cutter", "0", "0", "Params.canopy_z + Params.canopy_t - 1 mm",
                 "Params.bolt_d / 2", "Params.canopy_h - Params.canopy_t - Params.plate_t + 2 mm")
    spacer = boolean(doc, "Part::Cut", "Spacer", "Spacer tube", sp_out, sp_in, refine=False)
    pl = box(doc, "PlateBlank", "Mounting plate blank", ("-Params.plate_l / 2", "Params.plate_l / 2"),
             ("-Params.plate_w / 2", "Params.plate_w / 2"), ("Params.ceil_z - Params.plate_t", p("ceil_z")))
    pz, ph = "Params.ceil_z - Params.plate_t - 1 mm", "Params.plate_t + 2 mm"
    pl_holes = [vcyl(doc, "PlateThread", "Mounting plate threaded hole cutter", "0", "0", pz, "Params.bolt_d / 2", ph),
                vcyl(doc, "PlateAnchor1", "Mounting plate anchor hole cutter 1", "Params.anchor_pitch / 2", "0", pz,
                     "Params.anchor_d / 2", ph),
                vcyl(doc, "PlateAnchor2", "Mounting plate anchor hole cutter 2", "-Params.anchor_pitch / 2", "0", pz,
                     "Params.anchor_d / 2", ph)]
    plate = boolean(doc, "Part::Cut", "MountingPlate", "Mounting plate", pl,
                    boolean(doc, "Part::MultiFuse", "PlateHoles", "Mounting plate hole cutters", *pl_holes, refine=False))
    cup = vcyl(doc, "CanopyOuter", "Canopy outside", "0", "0", p("canopy_z"), "Params.canopy_d / 2", p("canopy_h"))
    cav = vcyl(doc, "CanopyCavity", "Canopy cavity cutter", "0", "0", "Params.canopy_z + Params.canopy_t",
               "Params.canopy_d / 2 - Params.canopy_t", p("canopy_h"))
    cz, chh = "Params.canopy_z - 1 mm", "Params.canopy_t + 2 mm"
    c_holes = [cav, vcyl(doc, "CanopyBoltHole", "Canopy bolt hole cutter", "0", "0", cz, "Params.hole_d / 2", chh),
               vcyl(doc, "CanopyGlandHole", "Canopy gland hole cutter", p("feed_top_x"), p("feed_off"), cz,
                    "Params.gland_d / 2", chh)]
    canopy = boolean(doc, "Part::Cut", "Canopy", "Canopy", cup,
                     boolean(doc, "Part::MultiFuse", "CanopyCuts", "Canopy cutters", *c_holes, refine=False))
    part(ring, "Ring", "base", "Stainless steel A4, welded ring 8 x 50 mm", "bought",
         "Hangs in the ceiling eye; the four wire ropes' upper loops sit on it side by side.")
    part(c_bolt, "Ceiling eye bolt", "base", "Stainless steel A4, forged collar eye bolt M10 (DIN 580)", "bought",
         "Up through the canopy floor and the spacer into the mounting plate's thread: clamps the canopy and takes "
         "the whole load into the plate.")
    part(spacer, "Spacer tube", "base", "Stainless steel tube 18 x 4", "made",
         "Cut to the canopy's inside height less the plate; the canopy is clamped between it and the eye bolt's collar.")
    part(plate, "Mounting plate", "base", "Steel flat bar 40 x 10, zinc plated", "made",
         "Tapped M10 in the middle. Fix to the ceiling structure (concrete or a joist, not plasterboard) with two "
         "anchors rated for the fitting's weight several times over; the anchors depend on the ceiling.")
    part(canopy, "Canopy", "stone", "Spun steel, black powder coat", "bought",
         "Covers the mounting plate and the driver. Drilled for the eye bolt in the middle and for the feed cable's "
         "gland; the mains supply comes in from the ceiling.")

    # ---- light: one channel, diffuser and strip per beam
    channels, diffusers, strips = [], [], []
    gw2, cw2 = "Params.groove_w / 2", "Params.groove_w / 2 - Params.prof_wall"
    for k in range(4):
        ox, oy = turn_ranges(k, (neg(GE), GE), (f"{GY} - {gw2}", f"{GY} + {gw2}"))
        outer = box(doc, f"Channel{k + 1}Outer", f"LED channel {k + 1} outside", ox, oy, ("0", p("groove_d")))
        cx_, cy_ = turn_ranges(k, (f"-({GE}) - 1 mm", GE + OVER), (f"{GY} - ({cw2})", f"{GY} + {cw2}"))
        cavity = box(doc, f"Channel{k + 1}Cavity", f"LED channel {k + 1} cavity cutter", cx_, cy_,
                     ("-1 mm", "Params.groove_d - Params.prof_wall"))
        channels.append(boolean(doc, "Part::Cut", f"LedChannel{k + 1}", f"LED channel {k + 1}", outer, cavity))
        dx, dy = turn_ranges(k, (neg(GE), GE), (f"{GY} - ({cw2})", f"{GY} + {cw2}"))
        diffusers.append(box(doc, f"Diffuser{k + 1}", f"Diffuser {k + 1}", dx, dy, ("0", p("diff_t"))))
        sx_, sy_ = turn_ranges(k, (f"-({GE}) + Params.strip_end", f"{GE} - Params.strip_end"),
                               (f"{GY} - Params.strip_w / 2", f"{GY} + Params.strip_w / 2"))
        strips.append(box(doc, f"LedStrip{k + 1}", f"LED strip {k + 1}", sx_, sy_,
                          ("Params.groove_d - Params.prof_wall - Params.strip_t", "Params.groove_d - Params.prof_wall")))
    for k, obj in enumerate(channels):
        part(obj, f"LED channel {k + 1}", "electrical", "Aluminium U-profile 16 x 12, anodised", "made",
             "Cut to chan_len, glued into the groove of beam {0}, open downwards; end caps drilled for the strip's leads.".format(k + 1))
    for k, obj in enumerate(diffusers):
        part(obj, f"Diffuser {k + 1}", "electrical", "Opal polycarbonate", "made",
             "Cut to chan_len, clipped into the channel's mouth, flush with the underside.")
    for k, obj in enumerate(strips):
        part(obj, f"LED strip {k + 1}", "electrical", "24 V LED strip, 2700 K, 10 W/m", "made",
             f"One length, strip_len, stuck to the channel floor of beam {k + 1}; its leads run through the wire "
             "channels round the corners to the next strip, all four in parallel.")

    # ---- driver in the canopy, feed cable alongside the +X+Y line to the entry bore in beam 1
    dy0 = "Params.spacer_d / 2 + Params.driver_gap"
    driver = box(doc, "Driver", "Driver", ("-Params.driver_l / 2", "Params.driver_l / 2"),
                 (f"-({dy0}) - Params.driver_w", neg(dy0)),
                 ("Params.canopy_z + Params.canopy_t", "Params.canopy_z + Params.canopy_t + Params.driver_h"))
    feed = tilted_cyl(doc, "FeedCable", "Feed cable", 1, 1, p("entry_x"), GY, "Params.beam_h + Params.feed_d / 2",
                      "Params.feed_d / 2", p("feed_len"), p("feed_angle"))
    part(driver, "Driver", "electrical", "24 V constant-voltage LED driver, 40 W", "bought",
         "On the canopy floor beside the spacer, fixed with two screws; mains in from the ceiling, 24 V out to the feed cable. "
         "Its size is a placeholder until the driver is chosen.")
    part(feed, "Feed cable", "electrical", "2-core flex 0.75 mm2, 24 V side, natural colour", "made",
         "Cut to feed_cut_len. Out of the canopy through a cable gland with strain relief, tied along the +X+Y "
         "line, down the entry bore in beam 1 into the wire channel.")

    for gname, label, layers in (("G_Wood", "Wood", ("wood",)), ("G_Hardware", "Suspension and fixings", ("base",)),
                                 ("G_Canopy", "Canopy", ("stone",)), ("G_Electrical", "Electrical", ("electrical",))):
        group = doc.addObject("App::DocumentObjectGroup", gname)
        group.Label = label
        group.Group = [o for o in PARTS if o.CrafterLayer in layers]
    doc.recompute()
    return doc


def q(doc, alias):
    """A parameter's value as a float in its internal unit (mm or deg)."""
    return float(doc.getObject("Params").get(alias).Value)


def check(doc, tag):
    """Recompute; log the parts and the derived lengths; True when all is valid and nothing overlaps."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    for obj in PARTS:
        shape = obj.Shape
        valid = shape.isValid() and len(shape.Solids) == 1 and shape.Volume > 0
        ok &= valid
        if not valid or tag == "as designed":
            bb = shape.BoundBox
            say(tag, obj.CrafterId, obj.Name, "solids", len(shape.Solids), "valid", shape.isValid(),
                "volume", round(shape.Volume, 3),
                "box", [round(v, 3) for v in (bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax)])
    overlaps = []
    for i, a in enumerate(PARTS):
        for b in PARTS[i + 1:]:
            if not a.Shape.BoundBox.intersect(b.Shape.BoundBox):
                continue
            overlap = a.Shape.common(b.Shape).Volume
            if overlap > 1e-3:
                overlaps.append((a.Name, b.Name, round(overlap, 4)))
    ok &= not overlaps
    # Every corner square must be filled by the two laps, less only the bolt hole, the counterbore and the
    # wire channel: no gap and no step at the joint.
    g = lambda alias: q(doc, alias)
    a, s2, h = g("in_half"), g("frame_size") / 2, g("beam_h")
    gaps = []
    beams = PARTS[:4]
    for j in range(4):
        sx, sy = turn_signs(j)
        sq = Part.makeBox(s2 - a, s2 - a, h, V(a if sx > 0 else -s2, a if sy > 0 else -s2, 0))
        k_lo, k_hi = j, (j + 1) % 4  # beam j keeps its lower half here; beam j+1 its upper half
        wood = beams[k_lo].Shape.common(sq).Volume + beams[k_hi].Shape.common(sq).Volume
        voids = [doc.getObject(f"BoltHole{j}").Shape, doc.getObject(f"Counterbore{j}").Shape,
                 doc.getObject(f"LinkA{j}").Shape, doc.getObject(f"LinkB{j}").Shape]
        void = voids[0].fuse(voids[1:]).common(sq).Volume
        gaps.append(round(sq.Volume - wood - void, 6))
        lower = beams[k_lo].Shape.common(sq).BoundBox
        upper = beams[k_hi].Shape.common(sq).BoundBox
        ok &= abs(lower.ZMax - h / 2) < 1e-6 and abs(upper.ZMin - h / 2) < 1e-6
    ok &= all(abs(x) < 1e-3 for x in gaps)
    # The feed cable must stay clear of the line it runs beside, and must open into the entry bore.
    feed = doc.getObject("FeedCable").Shape
    clears = {n: round(feed.distToShape(doc.getObject(n).Shape)[0], 3)
              for n in ("JuteRope0", "WireRope0", "CornerEyeBolt0", "Beam1", "Canopy", "Ring")}
    clear = min(clears.values())
    # The driver must fit the canopy.
    r_in = g("canopy_d") / 2 - g("canopy_t")
    corner = math.hypot(g("driver_l") / 2, g("spacer_d") / 2 + g("driver_gap") + g("driver_w"))
    fits = corner < r_in and g("driver_h") < g("canopy_h") - g("canopy_t") - g("plate_t")
    ok &= fits and clear > 0
    oak = sum(o.Shape.Volume for o in beams)
    say(tag, "overlaps", overlaps, "corner gaps mm3", gaps, "feed clearance mm", clears,
        "driver corner radius", round(corner, 1), "canopy inside radius", round(r_in, 1), "fits", fits)
    names = ("in_half", "corner_c", "groove_end", "chan_len", "strip_len", "line_top_z", "line_bot_z", "line_run",
             "line_rise", "line_len", "line_angle", "wire_cut_len", "rope_len", "feed_len", "feed_angle", "ceil_z")
    sheet = doc.getObject("Params")
    say(tag, "derived", {n: str(sheet.get(n)) for n in names})
    # What hangs on the four lines: the frame and everything on it, the lines themselves (kg per mm3:
    # oak 700 kg/m3, steel 7900, aluminium 2700, polycarbonate 1200, jute rope taken as 600 with its voids).
    density = {"Beam": 700e-9, "CornerEyeBolt": 7.9e-6, "FlangeNut": 7.9e-6, "WireRope": 7.9e-6, "JuteRope": 600e-9,
               "LedChannel": 2.7e-6, "Diffuser": 1.2e-6, "LedStrip": 1.5e-6}
    hung = {key: sum(o.Shape.Volume for o in PARTS if re.fullmatch(key + r"\d", o.Name)) * rho for key, rho in density.items()}
    total = sum(hung.values())
    tension = total * 9.81 / 4 / math.cos(math.radians(g("line_angle")))
    say(tag, "oak volume mm3", round(oak), "suspended kg", {k_: round(v, 3) for k_, v in hung.items()},
        "total kg", round(total, 2), "per line: vertical N", round(total * 9.81 / 4, 1), "tension N", round(tension, 1),
        "horizontal pull N", round(total * 9.81 / 4 * math.tan(math.radians(g("line_angle"))), 1),
        "beam volumes", [round(b.Shape.Volume, 3) for b in beams])
    top = max(o.Shape.BoundBox.ZMax for o in PARTS)
    low = min(o.Shape.BoundBox.ZMin for o in PARTS)
    say(tag, "lowest", round(low, 6), "highest", round(top, 3), "ceiling", round(g("ceil_z"), 3),
        "objects in error", broken, "->", "ok" if ok else "NOT OK")
    return ok and abs(low) < 1e-9 and abs(top - g("ceil_z")) < 1e-9


def hide_construction(doc):
    """FreeCAD's own Visibility flag: parts shown, helpers hidden (unverified in the interface)."""
    for obj in doc.Objects:
        if obj.TypeId in ("Spreadsheet::Sheet", "App::DocumentObjectGroup"):
            continue
        try:
            obj.Visibility = "CrafterId" in obj.PropertiesList
        except Exception as error:  # a property FreeCAD will not let a script change
            say("could not set visibility", obj.Name, error)


def bridge_size_module():
    """The bridge's finished-size module, to pin the parts' blanks; None if it is not found."""
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    folder = os.environ.get("CRAFTER_BRIDGE_FREECAD",
                            os.path.normpath(os.path.join(here, "..", "..", "..", "packages", "bridge", "freecad")))
    if not os.path.isfile(os.path.join(folder, "crafter_size.py")):
        return None
    sys.path.insert(0, folder)
    import crafter_size
    return crafter_size


def r6(v):
    """Rounded as the bridge writes geometry.json."""
    return round(float(v), 6)


def worked_out(doc):
    """Values that follow exactly from the parameters, by object name."""
    g = lambda alias: q(doc, alias)
    s2, a, w, h = g("frame_size") / 2, g("in_half"), g("beam_w"), g("beam_h")
    ge, gy, gw, gd, wall = g("groove_end"), g("groove_y"), g("groove_w"), g("groove_d"), g("prof_wall")
    out = {}
    for k in range(4):
        def turned(xr, yr, zr):
            for _ in range(k):
                xr, yr = yr, (-xr[1], -xr[0])
            return [xr[0], yr[0], zr[0]], [xr[1], yr[1], zr[1]]
        lo, hi = turned((-s2, s2), (a, s2), (0, h))
        out[f"Beam{k + 1}"] = {"finishedSizeMm": sorted([h, w, 2 * s2]), "boxMinMm": lo, "boxMaxMm": hi}
        lo, hi = turned((-ge, ge), (gy - gw / 2, gy + gw / 2), (0, gd))
        out[f"LedChannel{k + 1}"] = {"finishedSizeMm": sorted([gd, gw, 2 * ge]), "boxMinMm": lo, "boxMaxMm": hi,
                                     "volumeMm3": (gw * gd - (gw - 2 * wall) * (gd - wall)) * 2 * ge}
        lo, hi = turned((-ge, ge), (gy - gw / 2 + wall, gy + gw / 2 - wall), (0, g("diff_t")))
        out[f"Diffuser{k + 1}"] = {"finishedSizeMm": sorted([g("diff_t"), gw - 2 * wall, 2 * ge]),
                                   "boxMinMm": lo, "boxMaxMm": hi,
                                   "volumeMm3": g("diff_t") * (gw - 2 * wall) * 2 * ge}
        sl = g("strip_len")
        lo, hi = turned((-sl / 2, sl / 2), (gy - g("strip_w") / 2, gy + g("strip_w") / 2),
                        (gd - wall - g("strip_t"), gd - wall))
        out[f"LedStrip{k + 1}"] = {"finishedSizeMm": sorted([g("strip_t"), g("strip_w"), sl]),
                                   "boxMinMm": lo, "boxMaxMm": hi, "volumeMm3": g("strip_t") * g("strip_w") * sl}
        out[f"WireRope{k}"] = {"finishedSizeMm": [g("wire_d"), g("wire_d"), g("line_len")],
                               "volumeMm3": math.pi * (g("wire_d") / 2) ** 2 * g("line_len")}
        out[f"JuteRope{k}"] = {"finishedSizeMm": [g("rope_d"), g("rope_d"), g("rope_len")],
                               "volumeMm3": math.pi * ((g("rope_d") / 2) ** 2 - (g("rope_core_d") / 2) ** 2) * g("rope_len")}
    cz, ceil = g("canopy_z"), g("ceil_z")
    dy0 = g("spacer_d") / 2 + g("driver_gap")
    out["Driver"] = {"finishedSizeMm": sorted([g("driver_h"), g("driver_w"), g("driver_l")]),
                     "boxMinMm": [-g("driver_l") / 2, -dy0 - g("driver_w"), cz + g("canopy_t")],
                     "boxMaxMm": [g("driver_l") / 2, -dy0, cz + g("canopy_t") + g("driver_h")],
                     "volumeMm3": g("driver_l") * g("driver_w") * g("driver_h")}
    pt = g("plate_t")
    out["MountingPlate"] = {"finishedSizeMm": sorted([pt, g("plate_w"), g("plate_l")]),
                            "boxMinMm": [-g("plate_l") / 2, -g("plate_w") / 2, ceil - pt],
                            "boxMaxMm": [g("plate_l") / 2, g("plate_w") / 2, ceil],
                            "volumeMm3": (g("plate_l") * g("plate_w") - math.pi * (g("bolt_d") / 2) ** 2
                                          - 2 * math.pi * (g("anchor_d") / 2) ** 2) * pt}
    sl = g("canopy_h") - g("canopy_t") - pt
    out["Spacer"] = {"finishedSizeMm": [g("spacer_d"), g("spacer_d"), sl],
                     "boxMinMm": [-g("spacer_d") / 2, -g("spacer_d") / 2, cz + g("canopy_t")],
                     "boxMaxMm": [g("spacer_d") / 2, g("spacer_d") / 2, ceil - pt],
                     "volumeMm3": math.pi * ((g("spacer_d") / 2) ** 2 - (g("bolt_d") / 2) ** 2) * sl}
    out["FeedCable"] = {"finishedSizeMm": [g("feed_d"), g("feed_d"), g("feed_len")],
                        "volumeMm3": math.pi * (g("feed_d") / 2) ** 2 * g("feed_len")}
    out["Ring"] = {"volumeMm3": 2 * math.pi ** 2 * g("ring_mid_r") * (g("ring_t") / 2) ** 2}
    return out


def expected_result(doc):
    """The expected import result, measured on the finished document; worked-out values where exact."""
    size_mod = bridge_size_module()
    exact = worked_out(doc)
    parts = []
    for obj in PARTS:
        shape = obj.Shape
        bb = shape.optimalBoundingBox(False, False)
        entry = {"crafterId": obj.CrafterId, "objectName": obj.Name, "typeId": obj.TypeId}
        measured = {"boxMinMm": [bb.XMin, bb.YMin, bb.ZMin], "boxMaxMm": [bb.XMax, bb.YMax, bb.ZMax],
                    "volumeMm3": shape.Volume,
                    "finishedSizeMm": size_mod.finished_size(shape)["sizesMm"] if size_mod else "*"}
        worked = exact.get(obj.Name, {})
        for key in ("finishedSizeMm", "boxMinMm", "boxMaxMm", "volumeMm3"):
            value = worked.get(key, measured[key])
            if key in worked and measured[key] != "*":  # a worked-out value must agree with the measure
                a = value if isinstance(value, list) else [value]
                b = measured[key] if isinstance(measured[key], list) else [measured[key]]
                tol = 0.01 if key == "volumeMm3" else 0.001
                if any(abs(x - y) > tol / 10 for x, y in zip(a, b)):
                    raise RuntimeError(f"{obj.Name} {key}: worked out {a}, measured {b}")
            entry[key] = [r6(v) for v in value] if isinstance(value, list) else (value if value == "*" else r6(value))
        entry["problems"] = []
        parts.append(entry)
    helpers = [o for o in doc.Objects if o.isDerivedFrom("Part::Feature") and "CrafterId" not in o.PropertiesList]
    return {
        "fixture": NAME + ".FCStd",
        "note": ("Expected import result for the square beam pendant, written by generator/beam_pendant_build.py from "
                 "the finished document. Worked out from the parameters: the finished size and box of the four beams; "
                 "everything of the LED channels, diffusers, LED strips, the driver, the mounting plate and the spacer "
                 "tube; the finished size and volume of the wire ropes, jute ropes and feed cable; the ring's volume. "
                 "Regression pins, measured with FreeCAD's API on the generated shapes (Shape.Volume, "
                 "Shape.optimalBoundingBox(False, False)): the beams' volumes, the boxes of the tilted ropes and cable "
                 "and of the ring, and every value of the eye bolts, flange nuts and canopy; finished sizes not worked "
                 "out come from the bridge's own crafter_size.py run on the same shapes. Every worked-out value was "
                 "checked against the measure. Lengths in mm within 0.001; volumes within 0.01 mm3."),
        "outcome": "ok",
        "parts": parts,
        "unlinkedSolids": [],
        "helperCount": len(helpers),
        "unsupportedObjects": [],
        "conventionFindings": [],
        "parameterAliases": [p_[0] for p_ in PARAMS],
    }


try:
    say("freecad", ".".join(App.Version()[:3]))
    doc = build()
    sheet = doc.getObject("Params")
    ok = check(doc, "as designed")
    variations = [
        (("frame_size", "1200 mm"), ("drop", "750 mm")),
        (("beam_w", "100 mm"), ("beam_h", "80 mm"), ("groove_in", "16 mm"), ("groove_stop", "25 mm")),
        (("drop", "700 mm"), ("hook_r", "30 mm"), ("canopy_d", "260 mm"), ("feed_off", "70 mm")),
        (("frame_size", "800 mm"), ("beam_h", "100 mm"), ("cb_h", "20 mm")),
    ]
    design = {alias: value for alias, value, _ in PARAMS}
    for change in variations:
        for alias, value in change:
            sheet.set(sheet.getCellFromAlias(alias), "=" + value)
        ok &= check(doc, " ".join(f"{a}={v}" for a, v in change))
        for alias, _ in change:
            sheet.set(sheet.getCellFromAlias(alias), "=" + design[alias])
        ok &= check(doc, "back to design")
    hide_construction(doc)
    doc.recompute()
    stale = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    say("stale before save", stale)
    ok &= not stale
    expected = expected_result(doc)
    say("helperCount", expected["helperCount"], "parts", len(PARTS))
    for p_ in expected["parts"]:
        say("expected", json.dumps(p_))
    doc.saveAs(os.path.join(OUT, NAME + ".FCStd"))
    with open(os.path.join(OUT, NAME + ".expected.json"), "w", encoding="utf-8") as fh:
        json.dump(expected, fh, indent=1)
        fh.write("\n")
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
