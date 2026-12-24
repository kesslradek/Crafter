"""Build the part-as-tool fixture headless: pieces that are also used to cut their own recess.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd tool_build.py
Writes part_as_tool_test.FCStd and build.log into the folder. build.log must end with "OK".
Do not rename this file to a Python module name (spike S1).

A lamp base, modelled three ways side by side:
  Part workbench, the tool has an ID:
    Base (box) - Dowel (cylinder, CrafterId P-001) = BaseBored (Part::Cut)
  Part workbench, the tool has no ID:
    BaseBored - DriverBlock (box, the LED driver, no CrafterId) = BaseFinished (Part::Cut)
    The driver cuts its own recess in the underside of the base.
  PartDesign, the way the modelling guide recommends:
    Upright (Body) has a pocket for the peg, sized by the same parameters as UprightPeg (Body).
    Neither body uses the other, so both stay pieces on their own.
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
    ("base_length", "200 mm", "Base: length along X"),
    ("base_width", "120 mm", "Base: width along Y"),
    ("base_thickness", "30 mm", "Base: thickness"),
    ("dowel_d", "10 mm", "Dowel: diameter"),
    ("dowel_length", "50 mm", "Dowel: length; half of it sits in the base"),
    ("driver_length", "80 mm", "LED driver: length"),
    ("driver_width", "40 mm", "LED driver: width"),
    ("driver_height", "20 mm", "LED driver: height; its recess is cut from the underside"),
    ("upright_size", "40 mm", "Upright: square section"),
    ("upright_height", "150 mm", "Upright: height"),
    ("peg_d", "12 mm", "Peg under the upright: diameter"),
    ("peg_length", "30 mm", "Peg under the upright: length; half of it sits in the upright"),
    ("upright_x", "300 mm", "Upright: centre along X, beside the base; it stands on its peg"),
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


def bind(obj, **expressions):
    """Bind properties to expressions; a double underscore in a name stands for a dot."""
    for prop, expr in expressions.items():
        obj.setExpression(prop.replace("__", "."), expr)


def give_id(obj, crafter_id):
    """Add the CrafterId property the way Crafter's stamp does."""
    obj.addProperty("App::PropertyString", "CrafterId", "Crafter", "Permanent part ID. Never reuse or renumber.")
    obj.CrafterId = crafter_id


def body_with_square(doc, name, label, size_expr, height_expr):
    """A PartDesign Body: a square sketch centred on the origin, padded. Returns (body, pad)."""
    body = doc.addObject("PartDesign::Body", name)
    body.Label = label
    plane = [o for o in body.Origin.OriginFeatures if o.Role == "XY_Plane"][0]
    sketch = body.newObject("Sketcher::SketchObject", name + "Sketch")
    sketch.AttachmentSupport = [(plane, "")]
    sketch.MapMode = "FlatFace"
    pts = [V(-5, -5, 0), V(5, -5, 0), V(5, 5, 0), V(-5, 5, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
    for c in (("Horizontal", 0), ("Horizontal", 2), ("Vertical", 1), ("Vertical", 3)):
        sketch.addConstraint(Sketcher.Constraint(*c))
    sketch.addConstraint(Sketcher.Constraint("Symmetric", 0, 1, 1, 2, -1, 1))
    w = sketch.addConstraint(Sketcher.Constraint("DistanceX", 0, 1, 0, 2, 10))
    sketch.renameConstraint(w, "size_x")
    h = sketch.addConstraint(Sketcher.Constraint("DistanceY", 1, 1, 1, 2, 10))
    sketch.renameConstraint(h, "size_y")
    sketch.setExpression(".Constraints.size_x", size_expr)
    sketch.setExpression(".Constraints.size_y", size_expr)
    pad = body.newObject("PartDesign::Pad", name + "Pad")
    pad.Profile = sketch
    pad.setExpression("Length", height_expr)
    return body, pad


def build():
    """Build the document. Returns it."""
    doc = App.newDocument("PartAsTool")
    doc.Label = "Part as tool test"
    params_sheet(doc)
    doc.recompute()

    base = doc.addObject("Part::Box", "Base")
    base.Label = "Base blank"
    bind(base, Length="Params.base_length", Width="Params.base_width", Height="Params.base_thickness")
    dowel = doc.addObject("Part::Cylinder", "Dowel")
    dowel.Label = "Dowel"
    bind(dowel, Radius="Params.dowel_d / 2", Height="Params.dowel_length",
         Placement__Base__x="Params.base_length / 4", Placement__Base__y="Params.base_width / 2",
         Placement__Base__z="Params.base_thickness - Params.dowel_length / 2")
    give_id(dowel, "P-001")
    bored = doc.addObject("Part::Cut", "BaseBored")
    bored.Label = "Base with dowel hole"
    bored.Base = base
    bored.Tool = dowel
    driver = doc.addObject("Part::Box", "DriverBlock")
    driver.Label = "LED driver"
    bind(driver, Length="Params.driver_length", Width="Params.driver_width", Height="Params.driver_height",
         Placement__Base__x="Params.base_length / 2", Placement__Base__y="(Params.base_width - Params.driver_width) / 2")
    finished = doc.addObject("Part::Cut", "BaseFinished")
    finished.Label = "Base"
    finished.Base = bored
    finished.Tool = driver
    doc.recompute()

    upright, _ = body_with_square(doc, "Upright", "Upright", "Params.upright_size", "Params.upright_height")
    upright.setExpression(".Placement.Base.x", "Params.upright_x")
    upright.setExpression(".Placement.Base.z", "Params.peg_length / 2")
    plane = [o for o in upright.Origin.OriginFeatures if o.Role == "XY_Plane"][0]
    sketch = upright.newObject("Sketcher::SketchObject", "PegHoleSketch")
    sketch.AttachmentSupport = [(plane, "")]
    sketch.MapMode = "FlatFace"
    sketch.MapReversed = True
    geo = sketch.addGeometry(Part.Circle(V(0, 0, 0), V(0, 0, 1), 3), False)
    sketch.addConstraint(Sketcher.Constraint("Coincident", geo, 3, -1, 1))
    d = sketch.addConstraint(Sketcher.Constraint("Diameter", geo, 6))
    sketch.renameConstraint(d, "peg_hole_d")
    sketch.setExpression(".Constraints.peg_hole_d", "Params.peg_d")
    pocket = upright.newObject("PartDesign::Pocket", "PegHole")
    pocket.Profile = sketch
    pocket.setExpression("Length", "Params.peg_length / 2")

    peg = doc.addObject("PartDesign::Body", "UprightPeg")
    peg.Label = "Peg"
    peg.setExpression(".Placement.Base.x", "Params.upright_x")
    plane = [o for o in peg.Origin.OriginFeatures if o.Role == "XY_Plane"][0]
    sketch = peg.newObject("Sketcher::SketchObject", "PegSketch")
    sketch.AttachmentSupport = [(plane, "")]
    sketch.MapMode = "FlatFace"
    geo = sketch.addGeometry(Part.Circle(V(0, 0, 0), V(0, 0, 1), 3), False)
    sketch.addConstraint(Sketcher.Constraint("Coincident", geo, 3, -1, 1))
    d = sketch.addConstraint(Sketcher.Constraint("Diameter", geo, 6))
    sketch.renameConstraint(d, "peg_d")
    sketch.setExpression(".Constraints.peg_d", "Params.peg_d")
    pad = peg.newObject("PartDesign::Pad", "PegPad")
    pad.Profile = sketch
    pad.setExpression("Length", "Params.peg_length")
    doc.recompute()
    return doc


def check(doc):
    """Log the shapes that matter and whether the dowel and the peg fill their holes exactly."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    names = ("Dowel", "DriverBlock", "BaseFinished", "Upright", "UprightPeg")
    ok = not broken
    for name in names:
        shape = doc.getObject(name).Shape
        ok &= shape.isValid() and len(shape.Solids) == 1
        box = shape.BoundBox
        say(name, "solids", len(shape.Solids), "valid", shape.isValid(), "volume", round(shape.Volume, 3),
            "box", [round(v, 3) for v in (box.XMin, box.YMin, box.ZMin, box.XMax, box.YMax, box.ZMax)])
    base = doc.getObject("BaseFinished").Shape
    for name in ("Dowel", "DriverBlock"):
        overlap = base.common(doc.getObject(name).Shape).Volume
        say(name, "overlap with the finished base", round(overlap, 6))
        ok &= overlap < 1e-6
    overlap = doc.getObject("Upright").Shape.common(doc.getObject("UprightPeg").Shape).Volume
    say("UprightPeg overlap with the upright", round(overlap, 6))
    ok &= overlap < 1e-6
    say("objects in error", broken)
    return ok


try:
    say("freecad", ".".join(App.Version()[:3]))
    document = build()
    passed = check(document)
    document.saveAs(os.path.join(OUT, "part_as_tool_test.FCStd"))
    say("OK" if passed else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
