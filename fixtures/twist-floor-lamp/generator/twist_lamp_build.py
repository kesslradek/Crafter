"""Build the twisted two-blade floor lamp fixture headless.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd twist_lamp_build.py
Writes twist_floor_lamp_test.FCStd, twist_floor_lamp_test.expected.json and build.log into the folder.
build.log must end with "OK". Do not rename this file to a Python module name (spike S1).

The lamp, from a reference photo the owner supplied, dimensions estimated from the photo:
two walnut blades rise from a round black steel base and wind round each other like a two-strand
helix: apart near the floor, crossing at about 0.6 of their height, apart again and splayed at the
top. A strip of LED neon flex lies in a groove along the inner face of each blade, so the light
shines into the space between them. A 24 V driver sits in a pocket under the base, behind a cover
plate; a mains cable leaves the base through a hole in its rim.

Every piece is one PartDesign Body (guidelines 7.1, modelling guide section 2). The blades and the
LED strips are additive lofts through horizontal rectangular sections; each section is a sketch on
the body's own XY plane whose size, position and turn are expressions on Params. The two sides of
the lamp are the same shape turned 180 degrees about Z: each side's bodies are built with the same
features and the second side's bodies carry a Placement turned 180 degrees about Z. No link, clone,
mirror or array is used.

Geometry of a blade, as a function of the fraction f of the blade's height above the base (0 at
the foot, 1 at the tip):
  section centre at radius  r(f) = r_foot + rq_b * f + rq_c * f^2   (through r_foot, r_cross, r_top)
  angle about the axis      theta(f) = 180 deg + twist * f           (blade 1 starts on -X)
  section turned by         psi(f) = theta(f) + 90 deg + face_angle  (wide face against the tangent)
  width, thickness          linear from foot to top
  height                    z(f) = base_thk + blade_h * f
Seen from the front (looking along +Y) the blades cross where theta = 270 deg: f = 90 deg / twist.
"""
import json
import math
import os
import sys
import traceback

sys.dont_write_bytecode = True

import FreeCAD as App  # noqa: E402
import Part  # noqa: E402
import Sketcher  # noqa: E402

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
MODEL_NAME = "twist_floor_lamp_test.FCStd"
EXPECTED_NAME = "twist_floor_lamp_test.expected.json"
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")

SECTIONS = 13  # sections per loft: blade, groove cutter and LED strip each


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


# alias, value, comment. Values are estimates from the reference photo.
PARAMS = [
    ("lamp_height", "1650 mm", "Overall height: floor to the blade tips"),
    ("base_d", "300 mm", "Base: diameter"),
    ("base_thk", "45 mm", "Base: thickness"),
    ("twist", "150 deg", "Blades: turn of each blade about the lamp axis, foot to tip, anticlockwise seen from above; over 90 deg so they cross"),
    ("r_foot", "50 mm", "Blades: lamp axis to the centre of a blade's section at the foot"),
    ("r_cross", "75 mm", "Blades: lamp axis to the centre of a blade's section where the blades cross"),
    ("r_top", "100 mm", "Blades: lamp axis to the centre of a blade's section at the tip"),
    ("blade_w_foot", "75 mm", "Blades: width at the foot (also the socket's length)"),
    ("blade_w_top", "40 mm", "Blades: width at the tip"),
    ("blade_thk_foot", "24 mm", "Blades: thickness at the foot (also the socket's width)"),
    ("blade_thk_top", "20 mm", "Blades: thickness at the tip"),
    ("face_angle", "10 deg", "Blades: wide face turned from the tangent of its circle; 0 faces the axis, positive turns the leading edge inwards"),
    ("socket_depth", "25 mm", "Blades: tenon length, and depth of its socket in the base"),
    ("strip_w", "6 mm", "LED neon flex: width of the lit face"),
    ("strip_h", "12 mm", "LED neon flex: depth, from the lit face back"),
    ("groove_clear", "0.5 mm", "LED groove: clearance round the neon flex, each side and behind"),
    ("led_foot_gap", "60 mm", "LED: top of the base to the lower end of the neon flex"),
    ("led_tip_gap", "80 mm", "LED: upper end of the neon flex and its groove to the blade tip"),
    ("lead_hole_d", "6 mm", "Base: hole for the LED lead, from a socket floor to the wiring cavity"),
    ("cover_d", "270 mm", "Base: cover plate diameter, and its rebate in the underside"),
    ("cover_thk", "3 mm", "Base: cover plate thickness, and its rebate depth"),
    ("cavity_d", "250 mm", "Base: wiring cavity diameter, inside the cover rebate"),
    ("cavity_h", "10 mm", "Base: wiring cavity height above the cover plate"),
    ("driver_l", "120 mm", "Driver: length"),
    ("driver_w", "40 mm", "Driver: width"),
    ("driver_h", "22 mm", "Driver: height"),
    ("driver_y", "75 mm", "Driver: lamp axis to the driver's centre line, towards +Y (the back)"),
    ("driver_clear", "3 mm", "Driver pocket: clearance round the driver"),
    ("pocket_depth", "30 mm", "Driver pocket: depth from the underside of the base"),
    ("feed_d", "6 mm", "Mains cable: diameter"),
    ("feed_hole_d", "8 mm", "Mains cable: hole through the base rim"),
    ("feed_out", "100 mm", "Mains cable: length modelled beyond the rim of the base"),
    ("feed_len", "2500 mm", "Mains cable: length to buy, driver to plug (not modelled beyond feed_out)"),
    ("bolt_d", "8 mm", "Fixing bolt: thread diameter (M8)"),
    ("bolt_len", "25 mm", "Fixing bolt: length under the head"),
    ("bolt_head_d", "13 mm", "Fixing bolt: head diameter"),
    ("bolt_head_h", "8 mm", "Fixing bolt: head height"),
    ("bolt_hole_d", "9 mm", "Base: clearance hole for a fixing bolt"),
    ("bolt_offset", "17.5 mm", "Fixing bolt: along the tenon's wide face, from its centre"),
    ("insert_od", "12 mm", "Threaded insert: outer diameter, and its hole in the tenon"),
    ("insert_len", "20 mm", "Threaded insert: length, and its hole's depth in the tenon"),
    ("blade_h", "=lamp_height - base_thk", "Derived: blade height above the base"),
    ("cross_f", "=90 deg / twist", "Derived: fraction of the blade height where the blades cross, seen from the front"),
    ("cross_z", "=base_thk + blade_h * cross_f", "Derived: height of the crossing above the floor"),
    ("rq_c", "=((r_top - r_foot) * cross_f - (r_cross - r_foot)) / (cross_f * (1 - cross_f))",
     "Derived: blade radius curve r(f) = r_foot + rq_b f + rq_c f^2, coefficient of f^2"),
    ("rq_b", "=r_top - r_foot - rq_c", "Derived: blade radius curve, coefficient of f"),
    ("groove_w", "=strip_w + 2 * groove_clear", "Derived: LED groove width"),
    ("groove_depth", "=strip_h + groove_clear", "Derived: LED groove depth into the inner face"),
    ("web_thk", "=base_thk - socket_depth - cover_thk - cavity_h", "Derived: steel between the wiring cavity and a socket floor"),
    ("led_f0", "=led_foot_gap / blade_h", "Derived: fraction of the blade height where the neon flex starts"),
    ("led_f1", "=1 - led_tip_gap / blade_h", "Derived: fraction of the blade height where the neon flex and its groove end"),
    ("blade_r_mean", "=r_foot + rq_b / 2 + rq_c / 3", "Derived: mean radius of a blade's centre line"),
    ("blade_len", "=socket_depth + sqrt(blade_h ^ 2 + (twist * pi / (180 deg) * blade_r_mean) ^ 2)",
     "Derived: developed length of a blade along its centre line, tenon included (helix estimate, README)"),
    ("led_r_mean",
     "=sqrt((r_foot + rq_b * (led_f0 + led_f1) / 2 + rq_c * (led_f0 ^ 2 + led_f0 * led_f1 + led_f1 ^ 2) / 3"
     " - ((blade_thk_foot + (blade_thk_top - blade_thk_foot) * (led_f0 + led_f1) / 2 - strip_h) / 2) * cos(face_angle)) ^ 2"
     " + (((blade_thk_foot + (blade_thk_top - blade_thk_foot) * (led_f0 + led_f1) / 2 - strip_h) / 2) * sin(face_angle)) ^ 2)",
     "Derived: mean distance of the neon flex's centre line from the lamp axis"),
    ("led_len", "=(led_f1 - led_f0) * sqrt(blade_h ^ 2 + (twist * pi / (180 deg) * led_r_mean) ^ 2)",
     "Derived: developed length of one neon flex (helix estimate, README)"),
]

ALIASES = [p[0] for p in PARAMS]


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
    sheet.setColumnWidth("A", 130)
    sheet.setColumnWidth("C", 520)
    return sheet


# ---------------------------------------------------------------- expressions

def P(alias):
    """An expression reading one parameter."""
    assert alias in ALIASES, alias
    return "Params." + alias


def radius(f):
    """Lamp axis to a blade section's centre at fraction f."""
    return f"({P('r_foot')} + {P('rq_b')} * {f} + {P('rq_c')} * {f} ^ 2)"


def theta(f):
    """Angle of blade 1's section centre about the lamp axis at fraction f."""
    return f"(180 deg + {P('twist')} * {f})"


def psi(f):
    """Turn of a section about Z: the section's local X runs along the blade's wide face."""
    return f"({theta(f)} + 90 deg + {P('face_angle')})"


def width(f):
    return f"({P('blade_w_foot')} + ({P('blade_w_top')} - {P('blade_w_foot')}) * {f})"


def thickness(f):
    return f"({P('blade_thk_foot')} + ({P('blade_thk_top')} - {P('blade_thk_foot')}) * {f})"


def height(f):
    return f"({P('base_thk')} + {P('blade_h')} * {f})"


def at_section(f, a="0 mm", b="0 mm"):
    """Global x and y of the point (a, b) in the section frame at fraction f.

    The section frame has its origin on the section centre, X along the wide face and Y across
    it; +Y points to the blade's inner face, the side that faces the other blade.
    """
    x = f"({radius(f)} * cos({theta(f)}) + ({a}) * cos({psi(f)}) - ({b}) * sin({psi(f)}))"
    y = f"({radius(f)} * sin({theta(f)}) + ({a}) * sin({psi(f)}) + ({b}) * cos({psi(f)}))"
    return x, y


def foot_point(a, b, side):
    """Global x and y of the point (a, b) in a blade's foot frame, side 1 or side 2.

    Side 2 is side 1 turned 180 degrees about Z. Used for the features of the base, which hold
    both sides; the bodies of side 2 are turned by their own Placement instead.
    """
    x, y = at_section("(0 / 1)", a, b)
    return (x, y) if side == 1 else (f"-{x}", f"-{y}")


# ---------------------------------------------------------------- sketches

def plane(body, role):
    """One of the body's own origin planes: XY_Plane, XZ_Plane or YZ_Plane."""
    return [o for o in body.Origin.OriginFeatures if o.Role == role][0]


def new_sketch(body, name, label, role="XY_Plane"):
    """A sketch inside the body, attached flat to one of the body's own planes."""
    sketch = body.newObject("Sketcher::SketchObject", name)
    sketch.Label = label
    sketch.AttachmentSupport = [(plane(body, role), "")]
    sketch.MapMode = "FlatFace"
    return sketch


def place(sketch, x, y, z, angle=None):
    """Bind the sketch's AttachmentOffset (position, and turn about Z) to expressions."""
    sketch.AttachmentOffset = App.Placement(V(), App.Rotation(V(0, 0, 1), 10))
    sketch.setExpression(".AttachmentOffset.Base.x", x)
    sketch.setExpression(".AttachmentOffset.Base.y", y)
    sketch.setExpression(".AttachmentOffset.Base.z", z)
    if angle is not None:
        sketch.setExpression(".AttachmentOffset.Rotation.Angle", angle)


def centred_rectangle(sketch, width_expr, depth_expr):
    """A rectangle centred on the sketch origin; constraints `width` (X) and `depth` (Y) read Params."""
    pts = [V(-10, -5, 0), V(10, -5, 0), V(10, 5, 0), V(-10, 5, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
    for c in (("Horizontal", 0), ("Horizontal", 2), ("Vertical", 1), ("Vertical", 3)):
        sketch.addConstraint(Sketcher.Constraint(*c))
    sketch.addConstraint(Sketcher.Constraint("Symmetric", 0, 1, 1, 2, -1, 1))
    w = sketch.addConstraint(Sketcher.Constraint("DistanceX", 0, 1, 0, 2, 20))
    sketch.renameConstraint(w, "width")
    d = sketch.addConstraint(Sketcher.Constraint("DistanceY", 1, 1, 1, 2, 10))
    sketch.renameConstraint(d, "depth")
    sketch.setExpression(".Constraints.width", width_expr)
    sketch.setExpression(".Constraints.depth", depth_expr)


def centred_circles(sketch, *diameters):
    """Circles on the sketch origin; constraint `d1`, `d2`, ... reads each diameter expression."""
    for i, expr in enumerate(diameters, 1):
        geo = sketch.addGeometry(Part.Circle(V(0, 0, 0), V(0, 0, 1), 2 + 2 * i), False)
        sketch.addConstraint(Sketcher.Constraint("Coincident", geo, 3, -1, 1))
        c = sketch.addConstraint(Sketcher.Constraint("Diameter", geo, 4 + 4 * i))
        sketch.renameConstraint(c, f"d{i}")
        sketch.setExpression(f".Constraints.d{i}", expr)


def feature(body, type_id, name, label, profile, length=None, reversed_=False, sections=None):
    """A pad, pocket or loft in the body."""
    obj = body.newObject(type_id, name)
    obj.Label = label
    obj.Profile = profile
    if sections is not None:
        obj.Sections = sections
    if length is not None:
        obj.setExpression("Length", length)
    if reversed_:
        obj.Reversed = True
    return obj


def section_sketches(body, prefix, label, fractions, width_expr, depth_expr, centre_b):
    """One rectangular section sketch per fraction, placed and turned along blade 1's path.

    width_expr(f), depth_expr(f) and centre_b(f) give the rectangle's size and the Y offset of its
    centre in the section frame.
    """
    sketches = []
    for i, f in enumerate(fractions):
        sk = new_sketch(body, f"{prefix}{i:02d}", f"{label} section {i}")
        centred_rectangle(sk, width_expr(f), depth_expr(f))
        x, y = at_section(f, "0 mm", centre_b(f))
        place(sk, x, y, height(f), psi(f))
        sketches.append(sk)
    return sketches


def blade_fractions():
    n = SECTIONS - 1
    return [f"({i} / {n})" for i in range(SECTIONS)]


def groove_fractions():
    n = SECTIONS - 1
    return [f"({P('led_f1')} * {i} / {n})" for i in range(SECTIONS)]


def strip_fractions():
    n = SECTIONS - 1
    return [f"({P('led_f0')} + ({P('led_f1')} - {P('led_f0')}) * {i} / {n})" for i in range(SECTIONS)]


# ---------------------------------------------------------------- pieces

def turned(body, side):
    """Side 2 is side 1 turned 180 degrees about the lamp axis, by the body's own Placement."""
    if side == 2:
        body.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(0, 0, 1), 180))


def make_base(doc):
    """The base: a steel disc with two blade sockets on top and a wiring cavity underneath."""
    body = doc.addObject("PartDesign::Body", "Base")
    disc = new_sketch(body, "BaseOutline", "Base outline")
    centred_circles(disc, P("base_d"))
    feature(body, "PartDesign::Pad", "BaseDisc", "Base disc", disc, P("base_thk"))
    top = P("base_thk")
    floor = f"{P('base_thk')} - {P('socket_depth')}"
    for side in (1, 2):
        sk = new_sketch(body, f"Socket{side}Outline", f"Socket {side} outline")
        centred_rectangle(sk, P("blade_w_foot"), P("blade_thk_foot"))
        x, y = foot_point("0 mm", "0 mm", side)
        angle = psi("(0 / 1)") if side == 1 else f"{psi('(0 / 1)')} + 180 deg"
        place(sk, x, y, top, angle)
        feature(body, "PartDesign::Pocket", f"Socket{side}", f"Socket {side}", sk, P("socket_depth"))
    for side in (1, 2):
        sk = new_sketch(body, f"BoltHole{side}Outline", f"Bolt hole {side} outline")
        centred_circles(sk, P("bolt_hole_d"))
        x, y = foot_point(P("bolt_offset"), "0 mm", side)
        place(sk, x, y, floor)
        feature(body, "PartDesign::Pocket", f"BoltHole{side}", f"Bolt hole {side}", sk, P("web_thk"))
        sk = new_sketch(body, f"LeadHole{side}Outline", f"LED lead hole {side} outline")
        centred_circles(sk, P("lead_hole_d"))
        x, y = foot_point("0 mm", f"{P('blade_thk_foot')} / 2 - {P('groove_depth')} / 2", side)
        place(sk, x, y, floor)
        feature(body, "PartDesign::Pocket", f"LeadHole{side}", f"LED lead hole {side}", sk, P("web_thk"))
    sk = new_sketch(body, "CoverRebateOutline", "Cover rebate outline")
    centred_circles(sk, P("cover_d"))
    place(sk, "0 mm", "0 mm", "0 mm")
    feature(body, "PartDesign::Pocket", "CoverRebate", "Cover rebate", sk, P("cover_thk"), reversed_=True)
    sk = new_sketch(body, "CavityOutline", "Wiring cavity outline")
    centred_circles(sk, P("cavity_d"))
    place(sk, "0 mm", "0 mm", "0 mm")
    feature(body, "PartDesign::Pocket", "Cavity", "Wiring cavity", sk, f"{P('cover_thk')} + {P('cavity_h')}", reversed_=True)
    sk = new_sketch(body, "DriverPocketOutline", "Driver pocket outline")
    centred_rectangle(sk, f"{P('driver_l')} + 2 * {P('driver_clear')}", f"{P('driver_w')} + 2 * {P('driver_clear')}")
    place(sk, "0 mm", P("driver_y"), "0 mm", "0 deg")
    feature(body, "PartDesign::Pocket", "DriverPocket", "Driver pocket", sk, P("pocket_depth"), reversed_=True)
    sk = new_sketch(body, "FeedHoleOutline", "Mains cable hole outline", "YZ_Plane")
    centred_circles(sk, P("feed_hole_d"))
    place(sk, P("driver_y"), f"{P('cover_thk')} + {P('cavity_h')} / 2", f"{P('driver_l')} / 2 + {P('driver_clear')}")
    hole = feature(body, "PartDesign::Pocket", "FeedHole", "Mains cable hole", sk, reversed_=True)
    hole.Type = "ThroughAll"
    return body


def make_blade(doc, side):
    """A blade: a loft through tapered, turning sections, a straight tenon, the LED groove, the insert hole."""
    body = doc.addObject("PartDesign::Body", f"Blade{side}")
    turned(body, side)
    sections = section_sketches(body, f"B{side}Sec", f"Blade {side}", blade_fractions(), width, thickness,
                                lambda f: "0 mm")
    feature(body, "PartDesign::AdditiveLoft", f"Blade{side}Loft", f"Blade {side} loft", sections[0],
            sections=sections[1:])
    feature(body, "PartDesign::Pad", f"Blade{side}Tenon", f"Blade {side} tenon", sections[0], P("socket_depth"),
            reversed_=True)
    grooves = section_sketches(body, f"G{side}Sec", f"Blade {side} groove", groove_fractions(),
                               lambda f: P("groove_w"), lambda f: f"2 * {P('groove_depth')}",
                               lambda f: f"{thickness(f)} / 2")
    feature(body, "PartDesign::Pocket", f"Blade{side}TenonGroove", f"Blade {side} groove through the tenon",
            grooves[0], P("socket_depth"))
    feature(body, "PartDesign::SubtractiveLoft", f"Blade{side}Groove", f"Blade {side} LED groove", grooves[0],
            sections=grooves[1:])
    sk = new_sketch(body, f"Blade{side}InsertHoleOutline", f"Blade {side} insert hole outline")
    centred_circles(sk, P("insert_od"))
    x, y = foot_point(P("bolt_offset"), "0 mm", 1)
    place(sk, x, y, f"{P('base_thk')} - {P('socket_depth')}")
    feature(body, "PartDesign::Pocket", f"Blade{side}InsertHole", f"Blade {side} insert hole", sk, P("insert_len"),
            reversed_=True)
    return body


def make_strip(doc, side):
    """An LED neon flex: a loft through its sections, lying in the groove of its blade."""
    body = doc.addObject("PartDesign::Body", f"LedStrip{side}")
    turned(body, side)
    sections = section_sketches(body, f"L{side}Sec", f"LED strip {side}", strip_fractions(),
                                lambda f: P("strip_w"), lambda f: P("strip_h"),
                                lambda f: f"{thickness(f)} / 2 - {P('strip_h')} / 2")
    feature(body, "PartDesign::AdditiveLoft", f"LedStrip{side}Loft", f"LED strip {side} loft", sections[0],
            sections=sections[1:])
    return body


def make_insert(doc, side):
    """A threaded insert in the tenon, a tube."""
    body = doc.addObject("PartDesign::Body", f"Insert{side}")
    turned(body, side)
    sk = new_sketch(body, f"Insert{side}Outline", f"Insert {side} outline")
    centred_circles(sk, P("insert_od"), P("bolt_d"))
    x, y = foot_point(P("bolt_offset"), "0 mm", 1)
    place(sk, x, y, f"{P('base_thk')} - {P('socket_depth')}")
    feature(body, "PartDesign::Pad", f"Insert{side}Pad", f"Insert {side} pad", sk, P("insert_len"))
    return body


def make_bolt(doc, side):
    """A fixing bolt from the wiring cavity up through the base into the insert: head and shank."""
    body = doc.addObject("PartDesign::Body", f"Bolt{side}")
    turned(body, side)
    x, y = foot_point(P("bolt_offset"), "0 mm", 1)
    ceiling = f"{P('cover_thk')} + {P('cavity_h')}"
    head = new_sketch(body, f"Bolt{side}HeadOutline", f"Bolt {side} head outline")
    centred_circles(head, P("bolt_head_d"))
    place(head, x, y, f"{ceiling} - {P('bolt_head_h')}")
    feature(body, "PartDesign::Pad", f"Bolt{side}Head", f"Bolt {side} head", head, P("bolt_head_h"))
    shank = new_sketch(body, f"Bolt{side}ShankOutline", f"Bolt {side} shank outline")
    centred_circles(shank, P("bolt_d"))
    place(shank, x, y, ceiling)
    feature(body, "PartDesign::Pad", f"Bolt{side}Shank", f"Bolt {side} shank", shank, P("bolt_len"))
    return body


def make_driver(doc):
    body = doc.addObject("PartDesign::Body", "Driver")
    sk = new_sketch(body, "DriverOutline", "Driver outline")
    centred_rectangle(sk, P("driver_l"), P("driver_w"))
    place(sk, "0 mm", P("driver_y"), P("cover_thk"), "0 deg")
    feature(body, "PartDesign::Pad", "DriverPad", "Driver pad", sk, P("driver_h"))
    return body


def make_feed_cable(doc):
    """The mains cable from the driver's end, through the wiring cavity and the rim, out of the base."""
    body = doc.addObject("PartDesign::Body", "MainsCable")
    sk = new_sketch(body, "MainsCableOutline", "Mains cable outline", "YZ_Plane")
    centred_circles(sk, P("feed_d"))
    place(sk, P("driver_y"), f"{P('cover_thk')} + {P('cavity_h')} / 2", f"{P('driver_l')} / 2")
    feature(body, "PartDesign::Pad", "MainsCablePad", "Mains cable pad", sk,
            f"{P('base_d')} / 2 + {P('feed_out')} - {P('driver_l')} / 2")
    return body


def make_cover(doc):
    body = doc.addObject("PartDesign::Body", "CoverPlate")
    sk = new_sketch(body, "CoverPlateOutline", "Cover plate outline")
    centred_circles(sk, P("cover_d"))
    feature(body, "PartDesign::Pad", "CoverPlatePad", "Cover plate pad", sk, P("cover_thk"))
    return body


PARTS = []


def crafter(body, label, layer, material, kind, note):
    """Label the body and give it the five Crafter properties, declared as hex_build.py declares them."""
    body.Label = label
    props = (
        ("CrafterId", f"P-{len(PARTS) + 1:03d}", "Permanent part ID. Never reuse or renumber."),
        ("CrafterLayer", layer, "Crafter layer"),
        ("CrafterMaterial", material, "Material"),
        ("CrafterKind", kind, "part or placeholder"),
        ("CrafterNote", note, "Note shown with the part"),
    )
    for prop, value, doc in props:
        body.addProperty("App::PropertyString", prop, "Crafter", doc)
        setattr(body, prop, value)
    PARTS.append(body)
    return body


def build():
    """Build the document. Returns it."""
    doc = App.newDocument("TwistFloorLamp")
    doc.Label = "Twist floor lamp test"
    doc.Comment = ("Crafter test fixture: twisted two-blade walnut floor lamp with LED neon flex in the blades. "
                   "All dimensions are in the Params sheet.")
    params_sheet(doc)
    doc.recompute()
    crafter(make_base(doc), "Base", "stone", "Steel S235, powder-coated black", "made",
            "Disc profile-cut from 45 mm steel plate; sockets, holes, cover rebate, wiring cavity and driver pocket "
            "milled, then powder-coated. A machining job for a metal shop; about 18 kg, which keeps the lamp upright.")
    for side, where in ((1, "left"), (2, "right")):
        crafter(make_blade(doc, side), f"Blade {side} ({where} at the foot)", "wood", "Walnut, European", "made",
                "Bent-laminated from walnut strips over a twisted former, then shaped; the length is blade_len in "
                "Params. LED groove along the inner face; straight tenon glued and bolted into the base.")
    for side in (1, 2):
        crafter(make_insert(doc, side), f"Threaded insert {side}", "base", "Steel threaded insert for wood, M8",
                "bought", f"Screwed into the end grain of blade {side}'s tenon; takes the fixing bolt.")
    for side in (1, 2):
        crafter(make_strip(doc, side), f"LED neon flex {side}", "electrical",
                "LED neon flex 6 x 12 mm, 24 V, 2700 K, opal", "bought",
                f"Bedded in the groove of blade {side}, lit face flush. Cut length is led_len in Params; lead runs "
                "down the groove and through the lead hole to the driver.")
    crafter(make_driver(doc), "LED driver", "electrical", "24 V constant-voltage LED driver, 30 W", "bought",
            "Sits in the pocket under the base, on the cover plate. Choose a model that fits the pocket.")
    crafter(make_feed_cable(doc), "Mains cable", "electrical", "2-core mains cable 0.75 mm2, black, with plug",
            "bought", "Enters through the hole in the rim with a strain relief; buy feed_len from Params. "
                      "Only the part in and next to the base is modelled.")
    for side in (1, 2):
        crafter(make_bolt(doc, side), f"Fixing bolt {side}", "base", "Socket cap screw M8 x 25, steel, black",
                "bought", f"From the wiring cavity up through the base into the insert in blade {side}.")
    crafter(make_cover(doc), "Cover plate", "stone", "Steel sheet 3 mm, powder-coated black", "made",
            "Closes the wiring cavity and the driver pocket from below, in a rebate, flush. Fix with four "
            "countersunk screws into the rebate's ledge (not modelled); add felt pads to protect the floor.")
    doc.recompute()
    return doc


# ---------------------------------------------------------------- checks

def hide_construction(doc):
    """Set FreeCAD's own Visibility flag: bodies and their Tip shown, everything else hidden.

    A file saved without the interface has no view settings (no GuiDocument.xml). Whether the
    interface follows this flag when it opens the file was not checked.
    """
    for obj in doc.Objects:
        if obj.isDerivedFrom("PartDesign::Body") or obj.TypeId == "Spreadsheet::Sheet":
            continue
        try:
            obj.Visibility = False
        except Exception as error:  # a property FreeCAD will not let a script change
            say("could not hide", obj.Name, error)
    for body in PARTS:
        body.Visibility = True
        body.Tip.Visibility = True


def centreline_length(sheet, samples=4000, offset_b=None, f0=0.0, f1=1.0):
    """Length of the analytic path the loft follows, by fine sampling: the check on blade_len, led_len."""
    g = lambda a: float(sheet.get(a).Value) if hasattr(sheet.get(a), "Value") else float(sheet.get(a))
    rf, rb, rc = g("r_foot"), g("rq_b"), g("rq_c")
    tw = math.radians(g("twist"))
    phi = math.radians(g("face_angle"))
    bt, h, tf, tt = g("base_thk"), g("blade_h"), g("blade_thk_foot"), g("blade_thk_top")
    total, last = 0.0, None
    for i in range(samples + 1):
        f = f0 + (f1 - f0) * i / samples
        r = rf + rb * f + rc * f * f
        th = math.pi + tw * f
        ps = th + math.pi / 2 + phi
        b = 0.0 if offset_b is None else offset_b(f, tf + (tt - tf) * f)
        p = (r * math.cos(th) - b * math.sin(ps), r * math.sin(th) + b * math.cos(ps), bt + h * f)
        if last is not None:
            total += math.dist(p, last)
        last = p
    return total


def long_edges(shape, count):
    """Lengths of the `count` longest edges of a shape."""
    return sorted((e.Length for e in shape.Edges), reverse=True)[:count]


def check(doc, tag):
    """Recompute; log each part; True when every part is one valid solid and nothing overlaps."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    for body in PARTS:
        shape = body.Shape
        good = shape.isValid() and len(shape.Solids) == 1 and shape.Volume > 0
        ok &= good
        box = shape.BoundBox
        say(tag, body.Name, "solids", len(shape.Solids), "valid", shape.isValid(), "volume", round(shape.Volume, 3),
            "box", [round(v, 3) for v in (box.XMin, box.YMin, box.ZMin, box.XMax, box.YMax, box.ZMax)])
    worst = 0.0
    for i, a in enumerate(PARTS):
        for b in PARTS[i + 1:]:
            if not a.Shape.BoundBox.intersect(b.Shape.BoundBox):
                continue
            overlap = a.Shape.common(b.Shape).Volume
            worst = max(worst, overlap)
            if overlap > 1e-3:
                say(tag, "overlap", a.Name, b.Name, round(overlap, 6))
                ok = False
    gap = PARTS[1].Shape.distToShape(PARTS[2].Shape)[0]
    sheet = doc.getObject("Params")
    low = min(b.Shape.BoundBox.ZMin for b in PARTS)
    high = max(b.Shape.BoundBox.ZMax for b in PARTS)
    say(tag, "largest common volume of any pair", f"{worst:.3g}", "| closest approach blade to blade", round(gap, 3),
        "| lowest", round(low, 6), "highest", round(high, 6), "lamp_height", sheet.get("lamp_height"),
        "| cross_z", sheet.get("cross_z"), "| objects in error", broken)
    ok &= gap > 1.0 and abs(low) < 1e-9 and abs(high - float(sheet.get("lamp_height"))) < 1e-6
    # developed lengths: derived parameter, the analytic path sampled finely, and the loft's own edges
    blade_len = float(sheet.get("blade_len"))
    led_len = float(sheet.get("led_len"))
    path = centreline_length(sheet) + float(sheet.get("socket_depth"))
    loft = doc.getObject("Blade1Loft").AddSubShape
    loft_edges = long_edges(loft, 4)
    strip_edges = long_edges(PARTS[5].Shape, 4)
    sh = float(sheet.get("strip_h"))
    strip_path = centreline_length(sheet, offset_b=lambda f, t: t / 2 - sh / 2,
                                   f0=float(sheet.get("led_f0")), f1=float(sheet.get("led_f1")))
    say(tag, "blade_len", round(blade_len, 3), "| sampled centre line + tenon", round(path, 3),
        "| loft long edges + tenon", [round(e + float(sheet.get("socket_depth")), 3) for e in loft_edges],
        "mean", round(sum(loft_edges) / 4 + float(sheet.get("socket_depth")), 3))
    say(tag, "led_len", round(led_len, 3), "| sampled strip centre line", round(strip_path, 3),
        "| strip long edges", [round(e, 3) for e in strip_edges], "mean", round(sum(strip_edges) / 4, 3))
    ok &= abs(blade_len - path) < 0.005 * path and abs(led_len - strip_path) < 0.005 * strip_path
    return ok


def set_param(sheet, alias, value):
    sheet.set(sheet.getCellFromAlias(alias), "=" + value)


def fingerprint_inputs(body):
    """What the shape fingerprint is built from, minus the finished size: volume, area, counts."""
    s = body.Shape
    return round(s.Volume, 2), round(s.Area, 2), len(s.Faces), len(s.Edges)


# ---------------------------------------------------------------- expected result

def value(sheet, alias):
    return float(sheet.get(alias))


def expected_result(doc):
    """What import must report. Simple pieces worked out from the parameters; the base, blades and
    LED strips measured here with FreeCAD's own API on the finished document (regression pins)."""
    s = doc.getObject("Params")
    q = lambda a: value(s, a)
    pi = math.pi
    psi0 = math.radians(270 + q("face_angle"))
    bx = -q("r_foot") + q("bolt_offset") * math.cos(psi0)
    by = q("bolt_offset") * math.sin(psi0)
    floor = q("base_thk") - q("socket_depth")
    ceiling = q("cover_thk") + q("cavity_h")

    def cyl_box(x, y, d, z0, z1):
        return [x - d / 2, y - d / 2, z0], [x + d / 2, y + d / 2, z1]

    worked = {}
    worked["Insert1"] = ([q("insert_od"), q("insert_od"), q("insert_len")],
                         *cyl_box(bx, by, q("insert_od"), floor, floor + q("insert_len")),
                         pi / 4 * (q("insert_od") ** 2 - q("bolt_d") ** 2) * q("insert_len"))
    worked["Insert2"] = (worked["Insert1"][0], *cyl_box(-bx, -by, q("insert_od"), floor, floor + q("insert_len")),
                         worked["Insert1"][3])
    bolt_vol = pi / 4 * (q("bolt_head_d") ** 2 * q("bolt_head_h") + q("bolt_d") ** 2 * q("bolt_len"))
    bolt_size = [q("bolt_head_d"), q("bolt_head_d"), q("bolt_head_h") + q("bolt_len")]
    worked["Bolt1"] = (bolt_size, *cyl_box(bx, by, q("bolt_head_d"), ceiling - q("bolt_head_h"), ceiling + q("bolt_len")),
                       bolt_vol)
    worked["Bolt2"] = (bolt_size, *cyl_box(-bx, -by, q("bolt_head_d"), ceiling - q("bolt_head_h"),
                                           ceiling + q("bolt_len")), bolt_vol)
    worked["Driver"] = (sorted([q("driver_l"), q("driver_w"), q("driver_h")]),
                        [-q("driver_l") / 2, q("driver_y") - q("driver_w") / 2, q("cover_thk")],
                        [q("driver_l") / 2, q("driver_y") + q("driver_w") / 2, q("cover_thk") + q("driver_h")],
                        q("driver_l") * q("driver_w") * q("driver_h"))
    cable_len = q("base_d") / 2 + q("feed_out") - q("driver_l") / 2
    zc = q("cover_thk") + q("cavity_h") / 2
    worked["MainsCable"] = ([q("feed_d"), q("feed_d"), cable_len],
                            [q("driver_l") / 2, q("driver_y") - q("feed_d") / 2, zc - q("feed_d") / 2],
                            [q("driver_l") / 2 + cable_len, q("driver_y") + q("feed_d") / 2, zc + q("feed_d") / 2],
                            pi / 4 * q("feed_d") ** 2 * cable_len)
    worked["CoverPlate"] = ([q("cover_thk"), q("cover_d"), q("cover_d")],
                            [-q("cover_d") / 2, -q("cover_d") / 2, 0], [q("cover_d") / 2, q("cover_d") / 2, q("cover_thk")],
                            pi / 4 * q("cover_d") ** 2 * q("cover_thk"))
    ok = True
    parts = []
    for body in PARTS:
        shape = body.Shape
        box = shape.optimalBoundingBox(False, False)
        measured_min = [box.XMin, box.YMin, box.ZMin]
        measured_max = [box.XMax, box.YMax, box.ZMax]
        if body.Name in worked:
            size, bmin, bmax, vol = worked[body.Name]
            diff = max([abs(a - b) for a, b in zip(bmin + bmax, measured_min + measured_max)] + [abs(vol - shape.Volume)])
            say("expected", body.Name, "worked out from the parameters; largest difference from FreeCAD's measure",
                f"{diff:.2g}")
            ok &= diff < 1e-4
        elif body.Name == "Base":
            size = [q("base_thk"), q("base_d"), q("base_d")]
            bmin = [-q("base_d") / 2, -q("base_d") / 2, 0]
            bmax = [q("base_d") / 2, q("base_d") / 2, q("base_thk")]
            vol = round(shape.Volume, 6)
            diff = max(abs(a - b) for a, b in zip(bmin + bmax, measured_min + measured_max))
            say("expected Base: size and box worked out (difference", f"{diff:.2g})", "; volume pinned", vol)
            ok &= diff < 1e-4
        else:
            size = "*"
            bmin = [round(v, 6) for v in measured_min]
            bmax = [round(v, 6) for v in measured_max]
            vol = round(shape.Volume, 6)
            say("expected", body.Name, "box and volume pinned from FreeCAD's measure; finished size not compared")
        parts.append({
            "crafterId": body.CrafterId,
            "objectName": body.Name,
            "typeId": body.TypeId,
            "finishedSizeMm": size if size == "*" else [round(v, 6) for v in sorted(size)],
            "boxMinMm": [round(v, 6) for v in bmin],
            "boxMaxMm": [round(v, 6) for v in bmax],
            "volumeMm3": round(vol, 6),
            "problems": [],
        })
    helpers = [o.Name for o in doc.Objects if o.isDerivedFrom("Part::Feature") and o not in PARTS]
    result = {
        "fixture": MODEL_NAME,
        "note": ("Twisted two-blade floor lamp, 12 parts, one PartDesign Body each. Written by "
                 "generator/twist_lamp_build.py. Worked out from the parameters: every finished size, box and volume "
                 "of the inserts, bolts, driver, mains cable and cover plate, and the base's finished size and box. "
                 "Regression pins measured by the generator with Shape.Volume and Shape.optimalBoundingBox(False, False) "
                 "on the finished document: the base's volume, and the boxes and volumes of the two blades and two LED "
                 "strips (lofts). The finished sizes of the blades and LED strips are not compared ('*'): they come from "
                 "the bridge's own search, which FreeCAD's API does not reproduce. Lengths in mm within 0.001; "
                 "volumes within 0.01 mm3."),
        "outcome": "ok",
        "parts": parts,
        "unlinkedSolids": [],
        "helperCount": len(helpers),
        "unsupportedObjects": [],
        "conventionFindings": [],
        "parameterAliases": ALIASES,
    }
    say("helperCount", len(helpers))
    return result, ok


# ---------------------------------------------------------------- run

try:
    say("freecad", ".".join(App.Version()[:3]))
    doc = build()
    sheet = doc.getObject("Params")
    ok = check(doc, "as designed")
    say("fingerprint inputs blade 1", fingerprint_inputs(PARTS[1]), "blade 2", fingerprint_inputs(PARTS[2]))
    say("fingerprint inputs strip 1", fingerprint_inputs(PARTS[5]), "strip 2", fingerprint_inputs(PARTS[6]))
    variations = [
        (("twist", "200 deg"), ("r_top", "70 mm")),
        (("lamp_height", "1400 mm"), ("blade_w_foot", "60 mm"), ("face_angle", "30 deg"), ("r_cross", "55 mm")),
    ]
    design = dict((a, v) for a, v, _ in PARAMS)
    changed = sorted({a for changes in variations for a, _ in changes}, key=ALIASES.index)
    variations.append(tuple((a, design[a]) for a in changed))  # and back to the design
    for changes in variations:
        for alias, val in changes:
            set_param(sheet, alias, val)
        ok &= check(doc, " ".join(f"{a}={v}" for a, v in changes))
    hide_construction(doc)
    doc.recompute()
    stale = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    say("stale before save", stale)
    ok &= not stale
    result, exp_ok = expected_result(doc)
    ok &= exp_ok
    doc.saveAs(os.path.join(OUT, MODEL_NAME))
    with open(os.path.join(OUT, EXPECTED_NAME), "w", encoding="utf-8") as fh:
        json.dump(result, fh, indent=1)
        fh.write("\n")
    say("parts", len(PARTS), [(p.CrafterId, p.Name, p.Label) for p in PARTS])
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
