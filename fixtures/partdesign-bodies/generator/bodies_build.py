"""Build the PartDesign bodies fixture headless.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd bodies_build.py
Writes partdesign_bodies_test.FCStd and build.log into the folder. build.log must end with "OK".
The file must not be renamed to a Python module name (build.py, json.py): FreeCAD 26.3 would
import that module instead and do nothing (spike S1).

A small desk lamp modelled the way FreeCAD tutorials teach: one PartDesign Body per piece, each
made from sketches, pads and pockets, every dimension read from the Params sheet by an expression.
  BaseBody  base plate: pad, a cable hole, three screw holes made by a LinearPattern. Carries
            CrafterId P-001 on the body, the way Crafter's stamp would put it there.
  PostBody  upright: pad, a datum plane at its top, a cable channel pocketed from that plane.
            Placed by the body's Placement, driven by Params (post_x, base_thickness).
  ArmBody   arm on top: pad and a hole; its Placement is turned 30 degrees about Z, to test the
            finished size on a turned body.
  CapBody   cap glued on top of the post. Its sketch is attached to a face of PostBody (a
            reference across bodies), to test that a reference does not hide the referenced body.
No other body carries a CrafterId.
"""
import os
import traceback

import FreeCAD as App
import Part
import Sketcher

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


PARAMS = [
    ("base_length", "240 mm", "Base plate: length along X"),
    ("base_width", "140 mm", "Base plate: width along Y"),
    ("base_thickness", "24 mm", "Base plate: thickness"),
    ("hole_d", "10 mm", "Cable hole in base, post and arm: diameter"),
    ("screw_d", "5 mm", "Screw holes in the base: diameter"),
    ("screw_pitch", "60 mm", "Screw holes in the base: distance between centres"),
    ("post_size", "40 mm", "Post: square section"),
    ("post_height", "300 mm", "Post: height"),
    ("post_x", "60 mm", "Post: centre, distance from the base centre along X"),
    ("cap_size", "50 mm", "Cap on the post: square size"),
    ("cap_thickness", "10 mm", "Cap on the post: thickness"),
    ("arm_length", "180 mm", "Arm: length"),
    ("arm_width", "30 mm", "Arm: width"),
    ("arm_thickness", "20 mm", "Arm: thickness"),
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
        sheet.set(f"B{row}", "=" + value)
        sheet.setAlias(f"B{row}", alias)
        sheet.set(f"C{row}", comment)
    return sheet


def origin(body, role):
    """One of the body's own origin planes or axes (XY_Plane, X_Axis, ...)."""
    return [o for o in body.Origin.OriginFeatures if o.Role == role][0]


def new_sketch(body, name, support):
    """A sketch inside the body, attached flat to a plane or face."""
    sketch = body.newObject("Sketcher::SketchObject", name)
    sketch.AttachmentSupport = [support]
    sketch.MapMode = "FlatFace"
    return sketch


def centred_rectangle(sketch, width_expr, height_expr, prefix):
    """A rectangle centred on the sketch origin, its two sizes bound to expressions."""
    w, h = 10.0, 10.0
    pts = [V(-w, -h, 0), V(w, -h, 0), V(w, h, 0), V(-w, h, 0)]
    first = sketch.GeometryCount
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    g = [first + i for i in range(4)]
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", g[i], 2, g[(i + 1) % 4], 1))
    sketch.addConstraint(Sketcher.Constraint("Horizontal", g[0]))
    sketch.addConstraint(Sketcher.Constraint("Horizontal", g[2]))
    sketch.addConstraint(Sketcher.Constraint("Vertical", g[1]))
    sketch.addConstraint(Sketcher.Constraint("Vertical", g[3]))
    sketch.addConstraint(Sketcher.Constraint("Symmetric", g[0], 1, g[1], 2, -1, 1))
    width = sketch.addConstraint(Sketcher.Constraint("DistanceX", g[0], 1, g[0], 2, 2 * w))
    sketch.renameConstraint(width, prefix + "_width")
    height = sketch.addConstraint(Sketcher.Constraint("DistanceY", g[1], 1, g[1], 2, 2 * h))
    sketch.renameConstraint(height, prefix + "_height")
    sketch.setExpression(f".Constraints.{prefix}_width", width_expr)
    sketch.setExpression(f".Constraints.{prefix}_height", height_expr)


def circle(sketch, diameter_expr, x_expr, y_expr, prefix):
    """A circle whose diameter and centre are bound to expressions."""
    geo = sketch.addGeometry(Part.Circle(V(1, 1, 0), V(0, 0, 1), 2), False)
    d = sketch.addConstraint(Sketcher.Constraint("Diameter", geo, 4))
    sketch.renameConstraint(d, prefix + "_d")
    x = sketch.addConstraint(Sketcher.Constraint("DistanceX", -1, 1, geo, 3, 1))
    sketch.renameConstraint(x, prefix + "_x")
    y = sketch.addConstraint(Sketcher.Constraint("DistanceY", -1, 1, geo, 3, 1))
    sketch.renameConstraint(y, prefix + "_y")
    sketch.setExpression(f".Constraints.{prefix}_d", diameter_expr)
    sketch.setExpression(f".Constraints.{prefix}_x", x_expr)
    sketch.setExpression(f".Constraints.{prefix}_y", y_expr)


def pad(body, name, sketch, length_expr):
    """A pad of the sketch, its length bound to an expression."""
    feature = body.newObject("PartDesign::Pad", name)
    feature.Profile = sketch
    feature.setExpression("Length", length_expr)
    return feature


def pocket_through(body, name, sketch, both_ways):
    """A pocket through all material; both_ways cuts to both sides of the sketch plane."""
    feature = body.newObject("PartDesign::Pocket", name)
    feature.Profile = sketch
    feature.Type = "ThroughAll"
    feature.Midplane = both_ways
    return feature


def top_face_name(shape, z):
    """Name of the planar face of a shape that lies at height z and faces up."""
    for i, face in enumerate(shape.Faces, 1):
        if abs(face.BoundBox.ZMin - z) < 1e-6 and abs(face.BoundBox.ZMax - z) < 1e-6:
            if face.normalAt(*face.Surface.parameter(face.CenterOfMass)).z > 0.5:
                return f"Face{i}"
    raise RuntimeError("no top face found")


def build():
    """Build the document and return it, with the list of bodies."""
    doc = App.newDocument("PartDesignBodies")
    doc.Label = "PartDesign bodies test"
    params_sheet(doc)
    doc.recompute()

    base = doc.addObject("PartDesign::Body", "BaseBody")
    base.Label = "Base plate"
    s = new_sketch(base, "BaseSketch", (origin(base, "XY_Plane"), ""))
    centred_rectangle(s, "Params.base_length", "Params.base_width", "base")
    pad(base, "BasePad", s, "Params.base_thickness")
    s = new_sketch(base, "CableHoleSketch", (origin(base, "XY_Plane"), ""))
    circle(s, "Params.hole_d", "Params.post_x", "0 mm", "cable")
    pocket_through(base, "CableHole", s, True)
    s = new_sketch(base, "ScrewHoleSketch", (origin(base, "XY_Plane"), ""))
    circle(s, "Params.screw_d", "-Params.screw_pitch", "-Params.base_width / 4", "screw")
    screw = pocket_through(base, "ScrewHole", s, True)
    doc.recompute()
    pattern = base.newObject("PartDesign::LinearPattern", "ScrewHolePattern")
    pattern.Originals = [screw]
    pattern.Direction = (origin(base, "X_Axis"), [""])
    pattern.setExpression("Length", "2 * Params.screw_pitch")
    pattern.Occurrences = 3
    base.Tip = pattern
    base.addProperty("App::PropertyString", "CrafterId", "Crafter", "Permanent part ID. Never reuse or renumber.")
    base.CrafterId = "P-001"

    post = doc.addObject("PartDesign::Body", "PostBody")
    post.Label = "Post"
    post.setExpression(".Placement.Base.x", "Params.post_x")
    post.setExpression(".Placement.Base.z", "Params.base_thickness")
    s = new_sketch(post, "PostSketch", (origin(post, "XY_Plane"), ""))
    centred_rectangle(s, "Params.post_size", "Params.post_size", "post")
    pad(post, "PostPad", s, "Params.post_height")
    datum = post.newObject("PartDesign::Plane", "PostTopPlane")
    datum.AttachmentSupport = [(origin(post, "XY_Plane"), "")]
    datum.MapMode = "FlatFace"
    datum.setExpression(".AttachmentOffset.Base.z", "Params.post_height")
    s = new_sketch(post, "ChannelSketch", (datum, ""))
    circle(s, "Params.hole_d", "0 mm", "0 mm", "channel")
    pocket_through(post, "CableChannel", s, False)
    doc.recompute()

    cap = doc.addObject("PartDesign::Body", "CapBody")
    cap.Label = "Cap"
    top = top_face_name(post.Shape, post.Shape.BoundBox.ZMax)
    s = new_sketch(cap, "CapSketch", (post, top))
    centred_rectangle(s, "Params.cap_size", "Params.cap_size", "cap")
    pad(cap, "CapPad", s, "Params.cap_thickness")

    arm = doc.addObject("PartDesign::Body", "ArmBody")
    arm.Label = "Arm"
    arm.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(0, 0, 1), 30))
    arm.setExpression(".Placement.Base.x", "Params.post_x")
    arm.setExpression(".Placement.Base.z", "Params.base_thickness + Params.post_height + Params.cap_thickness")
    s = new_sketch(arm, "ArmSketch", (origin(arm, "XY_Plane"), ""))
    centred_rectangle(s, "Params.arm_length", "Params.arm_width", "arm")
    pad(arm, "ArmPad", s, "Params.arm_thickness")
    s = new_sketch(arm, "ArmHoleSketch", (origin(arm, "XY_Plane"), ""))
    circle(s, "Params.hole_d", "Params.arm_length / 2 - Params.arm_width / 2", "0 mm", "arm_hole")
    pocket_through(arm, "ArmHole", s, True)
    doc.recompute()
    return doc, [base, post, cap, arm]


def check(doc, bodies, tag):
    """Recompute, then log each body's solids, validity and box. True when all is as designed."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    for body in bodies:
        shape = body.Shape
        box = shape.BoundBox
        good = shape.isValid() and len(shape.Solids) == 1
        ok &= good
        say(tag, body.Name, "solids", len(shape.Solids), "valid", shape.isValid(), "volume", round(shape.Volume, 3),
            "box", [round(v, 3) for v in (box.XMin, box.YMin, box.ZMin, box.XMax, box.YMax, box.ZMax)])
    say(tag, "objects in error", broken)
    return ok


try:
    say("freecad", ".".join(App.Version()[:3]))
    doc, bodies = build()
    ok = check(doc, bodies, "as designed")
    sheet = doc.getObject("Params")
    sheet.set(sheet.getCellFromAlias("post_height"), "=360 mm")
    ok &= check(doc, bodies, "post_height 360")
    sheet.set(sheet.getCellFromAlias("post_height"), "=300 mm")
    ok &= check(doc, bodies, "post_height 300")
    doc.saveAs(os.path.join(OUT, "partdesign_bodies_test.FCStd"))
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
