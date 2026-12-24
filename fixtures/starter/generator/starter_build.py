"""Build the starter model headless: the model the owner copies to make a first real design.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd starter_build.py
Writes starter_lamp.FCStd and build.log into the folder. build.log must end with "OK".
Do not rename this file to a Python module name (spike S1).

A table lamp stand of three pieces, one PartDesign Body each, every dimension in the Params sheet:
  Base       a square block with a cable hole through its centre
  Upright    a square post standing on the base, with the cable channel through its length
  CrossArm   an arm across the top of the upright, with the cable hole through its centre
It follows guidelines 7.1: millimetres, Z up, the underside at Z = 0, one solid per piece, each
dimension an aliased cell of Params with a comment in column C, read by expressions. No piece has a
CrafterId: Crafter proposes them at the first import.

Each body is built the same way, the way the modelling guide teaches it: a sketch on the body's own
XY plane, padded; a second sketch on the same plane with a circle, pocketed through all, both ways.
Each body is placed by its Placement, bound to parameters. Sketch dimensions are named after the
parameter they read.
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
    ("base_size", "200 mm", "Base: length and width, square"),
    ("base_thickness", "30 mm", "Base: thickness"),
    ("post_size", "40 mm", "Upright: square section; also the cross arm's width"),
    ("post_height", "300 mm", "Upright: height, standing on the base"),
    ("arm_length", "180 mm", "Cross arm: length, centred on the upright"),
    ("arm_thickness", "20 mm", "Cross arm: thickness"),
    ("cable_hole_d", "8 mm", "Cable hole through base, upright and cross arm: diameter"),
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
    sheet.setStyle("A1:C1", "bold")
    sheet.setColumnWidth("A", 120)
    sheet.setColumnWidth("C", 380)
    return sheet


def xy_plane(body):
    """The body's own XY plane."""
    return [o for o in body.Origin.OriginFeatures if o.Role == "XY_Plane"][0]


def new_sketch(body, name):
    """A sketch inside the body, flat on the body's own XY plane."""
    sketch = body.newObject("Sketcher::SketchObject", name)
    sketch.AttachmentSupport = [(xy_plane(body), "")]
    sketch.MapMode = "FlatFace"
    return sketch


def centred_rectangle(sketch, width_alias, depth_alias):
    """A rectangle centred on the sketch origin; its width and depth read two parameters.

    The two size constraints are named after the parameters, so the sketch reads like the sheet.
    """
    pts = [V(-10, -10, 0), V(10, -10, 0), V(10, 10, 0), V(-10, 10, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
    for c in (("Horizontal", 0), ("Horizontal", 2), ("Vertical", 1), ("Vertical", 3)):
        sketch.addConstraint(Sketcher.Constraint(*c))
    sketch.addConstraint(Sketcher.Constraint("Symmetric", 0, 1, 1, 2, -1, 1))
    width = sketch.addConstraint(Sketcher.Constraint("DistanceX", 0, 1, 0, 2, 20))
    sketch.renameConstraint(width, width_alias if width_alias != depth_alias else width_alias + "_x")
    depth = sketch.addConstraint(Sketcher.Constraint("DistanceY", 1, 1, 1, 2, 20))
    sketch.renameConstraint(depth, depth_alias if width_alias != depth_alias else depth_alias + "_y")
    names = [sketch.Constraints[width].Name, sketch.Constraints[depth].Name]
    sketch.setExpression(f".Constraints.{names[0]}", f"Params.{width_alias}")
    sketch.setExpression(f".Constraints.{names[1]}", f"Params.{depth_alias}")


def centred_circle(sketch, diameter_alias):
    """A circle on the sketch origin whose diameter reads a parameter."""
    geo = sketch.addGeometry(Part.Circle(V(0, 0, 0), V(0, 0, 1), 3), False)
    sketch.addConstraint(Sketcher.Constraint("Coincident", geo, 3, -1, 1))
    d = sketch.addConstraint(Sketcher.Constraint("Diameter", geo, 6))
    sketch.renameConstraint(d, diameter_alias)
    sketch.setExpression(f".Constraints.{diameter_alias}", f"Params.{diameter_alias}")


def piece(doc, name, label, width_alias, depth_alias, height_alias, z_expr):
    """One piece: a body with a padded rectangle and a cable hole through it, placed at height z."""
    body = doc.addObject("PartDesign::Body", name)
    body.Label = label
    if z_expr is not None:
        body.setExpression(".Placement.Base.z", z_expr)
    outline = new_sketch(body, name + "Sketch")
    outline.Label = label + " outline"
    centred_rectangle(outline, width_alias, depth_alias)
    pad = body.newObject("PartDesign::Pad", name + "Pad")
    pad.Label = label + " pad"
    pad.Profile = outline
    pad.setExpression("Length", f"Params.{height_alias}")
    hole_sketch = new_sketch(body, name + "HoleSketch")
    hole_sketch.Label = label + " cable hole outline"
    centred_circle(hole_sketch, "cable_hole_d")
    hole = body.newObject("PartDesign::Pocket", name + "CableHole")
    hole.Label = label + " cable hole"
    hole.Profile = hole_sketch
    hole.Type = "ThroughAll"
    hole.Midplane = True
    return body


def hide_construction(doc):
    """Set FreeCAD's own Visibility flag: bodies and their last feature shown, the rest hidden.

    A file saved without the interface has no view settings (no GuiDocument.xml). Whether the
    interface follows this flag when it opens the file was not checked; show_parts.FCMacro is the
    remedy if it does not.
    """
    for obj in doc.Objects:
        if obj.isDerivedFrom("PartDesign::Body") or obj.TypeId == "Spreadsheet::Sheet":
            continue
        try:
            obj.Visibility = False
        except Exception as error:  # a property FreeCAD will not let a script change
            say("could not hide", obj.Name, error)
    for body in [o for o in doc.Objects if o.isDerivedFrom("PartDesign::Body")]:
        body.Visibility = True
        body.Tip.Visibility = True


def build():
    """Build the document. Returns it and its three bodies."""
    doc = App.newDocument("StarterLamp")
    doc.Label = "Starter lamp"
    doc.Comment = "Crafter starter model: copy this file to start a design. All dimensions are in the Params sheet."
    params_sheet(doc)
    doc.recompute()
    base = piece(doc, "Base", "Base", "base_size", "base_size", "base_thickness", None)
    upright = piece(doc, "Upright", "Upright", "post_size", "post_size", "post_height", "Params.base_thickness")
    arm = piece(doc, "CrossArm", "Cross arm", "arm_length", "post_size", "arm_thickness",
                "Params.base_thickness + Params.post_height")
    doc.recompute()
    hide_construction(doc)
    return doc, [base, upright, arm]


def check(doc, bodies, tag):
    """Recompute; log each body; True when every body is one valid solid and nothing overlaps."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    for body in bodies:
        shape = body.Shape
        ok &= shape.isValid() and len(shape.Solids) == 1
        box = shape.BoundBox
        say(tag, body.Name, "solids", len(shape.Solids), "valid", shape.isValid(), "volume", round(shape.Volume, 3),
            "box", [round(v, 3) for v in (box.XMin, box.YMin, box.ZMin, box.XMax, box.YMax, box.ZMax)])
    for i, a in enumerate(bodies):
        for b in bodies[i + 1:]:
            overlap = a.Shape.common(b.Shape).Volume
            if overlap > 1e-6:
                say(tag, "overlap", a.Name, b.Name, round(overlap, 3))
                ok = False
    low = min(b.Shape.BoundBox.ZMin for b in bodies)
    say(tag, "lowest point", round(low, 6), "objects in error", broken)
    return ok and abs(low) < 1e-9


try:
    say("freecad", ".".join(App.Version()[:3]))
    doc, bodies = build()
    ok = check(doc, bodies, "as designed")
    sheet = doc.getObject("Params")
    for alias, value in (("post_height", "450 mm"), ("base_size", "160 mm"), ("post_height", "300 mm"), ("base_size", "200 mm")):
        sheet.set(sheet.getCellFromAlias(alias), "=" + value)
        ok &= check(doc, bodies, f"{alias} {value}")
    hide_construction(doc)
    say("visibility", [(o.Name, o.Visibility) for o in doc.Objects])
    doc.saveAs(os.path.join(OUT, "starter_lamp.FCStd"))
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
