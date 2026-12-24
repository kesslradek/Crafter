"""Build the model-conventions fixtures headless: models that break guidelines 7.1 on purpose.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd conventions_build.py
Writes conventions_test.FCStd, conventions_no_params_test.FCStd,
conventions_sheet_label_test.FCStd and build.log into the folder. build.log must end with "OK".
Do not rename this file to a Python module name (spike S1).

conventions_test.FCStd breaks one rule per object, and the document breaks two more:
  Params        foot_height has no comment in column C; B8 holds a number with no alias
  Plinth        Height typed in as 30 mm while the parameter plinth_height is 30 mm
  ShelfSketch   a sketch dimension typed in as 200 mm while plinth_length is 200 mm
  ShelfPad      the CrafterId (P-003) is on a feature inside the Shelf body, not on the body
  TwinBlocks    a body whose one sketch holds two separate squares: two solids, CrafterId P-001
  LooseTwins    the same without an ID
  BrokenPiece   a solid whose shell is open: not a valid solid, CrafterId P-002
  LooseBroken   the same without an ID
  Drawer        a box inside an App::Part container (Cabinet) that is moved: the position the
                file stores for the box is not where it is
  EmptyBody     a body with a sketch and nothing padded yet
  the document  unit system MKS (metres); nothing sits at Z = 0 (everything is lifted 5 mm)
conventions_no_params_test.FCStd: the dimensions are in a sheet called Spreadsheet, labelled
  Dimensions; there is no sheet named or labelled Params.
conventions_sheet_label_test.FCStd: the sheet's name is Spreadsheet and its label is Params,
  which is what FreeCAD's interface gives when a new sheet is renamed. Expressions refer to it
  as Params.size. This one follows the conventions.
"""
import os
import traceback

import FreeCAD as App
import Part
import Sketcher

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")
LIFT_MM = 5.0  # typed in on purpose: the whole model is lifted off Z = 0


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


def give_id(obj, crafter_id):
    """Add the CrafterId property the way Crafter's stamp does."""
    obj.addProperty("App::PropertyString", "CrafterId", "Crafter", "Permanent part ID. Never reuse or renumber.")
    obj.CrafterId = crafter_id


def bind(obj, **expressions):
    """Bind properties to expressions; a double underscore in a name stands for a dot."""
    for prop, expr in expressions.items():
        obj.setExpression(prop.replace("__", "."), expr)


def xy_plane(body):
    """The body's own XY plane."""
    return [o for o in body.Origin.OriginFeatures if o.Role == "XY_Plane"][0]


def square(sketch, x, y, size_expr, name):
    """A square in a sketch, its corner at (x, 0) on the sketch's X axis, its size bound to an expression."""
    first = sketch.GeometryCount
    pts = [V(x, y, 0), V(x + 10, y, 0), V(x + 10, y + 10, 0), V(x, y + 10, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    g = [first + i for i in range(4)]
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", g[i], 2, g[(i + 1) % 4], 1))
    for c in (("Horizontal", g[0]), ("Horizontal", g[2]), ("Vertical", g[1]), ("Vertical", g[3])):
        sketch.addConstraint(Sketcher.Constraint(*c))
    if x == 0:
        sketch.addConstraint(Sketcher.Constraint("Coincident", g[0], 1, -1, 1))
    else:
        sketch.addConstraint(Sketcher.Constraint("PointOnObject", g[0], 1, -1))
        gap = sketch.addConstraint(Sketcher.Constraint("DistanceX", -1, 1, g[0], 1, x))
        sketch.renameConstraint(gap, name + "_offset")
    w = sketch.addConstraint(Sketcher.Constraint("DistanceX", g[0], 1, g[0], 2, 10))
    sketch.renameConstraint(w, name + "_x")
    h = sketch.addConstraint(Sketcher.Constraint("DistanceY", g[1], 1, g[1], 2, 10))
    sketch.renameConstraint(h, name + "_y")
    sketch.setExpression(f".Constraints.{name}_x", size_expr)
    sketch.setExpression(f".Constraints.{name}_y", size_expr)


def twin_body(doc, name, x_mm):
    """A body whose one sketch holds two separate squares, padded: one body, two solids."""
    body = doc.addObject("PartDesign::Body", name)
    body.Placement = App.Placement(V(x_mm, 300, LIFT_MM), App.Rotation())
    sketch = body.newObject("Sketcher::SketchObject", name + "Sketch")
    sketch.AttachmentSupport = [(xy_plane(body), "")]
    sketch.MapMode = "FlatFace"
    square(sketch, 0, 0, "Params.twin_size", "left")
    square(sketch, 60, 0, "Params.twin_size", "right")
    pad = body.newObject("PartDesign::Pad", name + "Pad")
    pad.Profile = sketch
    pad.setExpression("Length", "Params.twin_size")
    return body


def open_shell_solid(x_mm):
    """A box with its top face missing, made into a solid: one solid that is not valid."""
    shape = Part.makeBox(40, 40, 40, V(x_mm, 500, LIFT_MM))
    return Part.Solid(Part.Shell(shape.Faces[:5]))


def build_broken():
    """conventions_test.FCStd: one broken rule per object. Returns the document."""
    doc = App.newDocument("Conventions")
    doc.Label = "Conventions test"
    sheet = doc.addObject("Spreadsheet::Sheet", "Params")
    rows = [
        ("plinth_length", "200 mm", "Plinth: length"),
        ("plinth_width", "100 mm", "Plinth: width"),
        ("plinth_height", "30 mm", "Plinth: height"),
        ("twin_size", "40 mm", "Twin blocks: cube size"),
        ("shelf_depth", "80 mm", "Shelf: depth"),
        ("foot_height", "15 mm", None),
    ]
    sheet.set("A1", "Name")
    sheet.set("B1", "Value")
    sheet.set("C1", "What it sets")
    for row, (alias, value, comment) in enumerate(rows, 2):
        sheet.set(f"A{row}", alias)
        sheet.set(f"B{row}", "=" + value)
        sheet.setAlias(f"B{row}", alias)
        if comment is not None:
            sheet.set(f"C{row}", comment)
    sheet.set("A8", "spare")
    sheet.set("B8", "=12 mm")
    sheet.set("C8", "A value with no alias")
    doc.recompute()

    plinth = doc.addObject("Part::Box", "Plinth")
    plinth.Label = "Plinth"
    bind(plinth, Length="Params.plinth_length", Width="Params.plinth_width")
    plinth.Height = 30
    plinth.Placement = App.Placement(V(0, 0, LIFT_MM), App.Rotation())

    shelf = doc.addObject("PartDesign::Body", "Shelf")
    shelf.Label = "Shelf"
    shelf.Placement = App.Placement(V(0, 150, LIFT_MM), App.Rotation())
    sketch = shelf.newObject("Sketcher::SketchObject", "ShelfSketch")
    sketch.AttachmentSupport = [(xy_plane(shelf), "")]
    sketch.MapMode = "FlatFace"
    pts = [V(0, 0, 0), V(200, 0, 0), V(200, 80, 0), V(0, 80, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
    for c in (("Horizontal", 0), ("Horizontal", 2), ("Vertical", 1), ("Vertical", 3)):
        sketch.addConstraint(Sketcher.Constraint(*c))
    sketch.addConstraint(Sketcher.Constraint("Coincident", 0, 1, -1, 1))
    w = sketch.addConstraint(Sketcher.Constraint("DistanceX", 0, 1, 0, 2, 200))
    sketch.renameConstraint(w, "shelf_width")
    h = sketch.addConstraint(Sketcher.Constraint("DistanceY", 1, 1, 1, 2, 80))
    sketch.renameConstraint(h, "shelf_depth")
    sketch.setExpression(".Constraints.shelf_depth", "Params.shelf_depth")
    pad = shelf.newObject("PartDesign::Pad", "ShelfPad")
    pad.Profile = sketch
    pad.setExpression("Length", "Params.foot_height")
    give_id(pad, "P-003")

    give_id(twin_body(doc, "TwinBlocks", 0), "P-001")
    twin_body(doc, "LooseTwins", 250)

    broken = doc.addObject("Part::Feature", "BrokenPiece")
    broken.Label = "Broken piece"
    broken.Shape = open_shell_solid(0)
    give_id(broken, "P-002")
    loose = doc.addObject("Part::Feature", "LooseBroken")
    loose.Label = "Loose broken piece"
    loose.Shape = open_shell_solid(100)

    cabinet = doc.addObject("App::Part", "Cabinet")
    cabinet.Label = "Cabinet"
    cabinet.Placement = App.Placement(V(400, 0, LIFT_MM), App.Rotation())
    drawer = doc.addObject("Part::Box", "Drawer")
    drawer.Label = "Drawer"
    bind(drawer, Length="Params.shelf_depth", Width="Params.shelf_depth", Height="Params.twin_size")
    cabinet.addObject(drawer)

    empty = doc.addObject("PartDesign::Body", "EmptyBody")
    empty.Label = "Empty body"
    empty.Placement = App.Placement(V(0, 700, LIFT_MM), App.Rotation())
    sketch = empty.newObject("Sketcher::SketchObject", "EmptyBodySketch")
    sketch.AttachmentSupport = [(xy_plane(empty), "")]
    sketch.MapMode = "FlatFace"
    sketch.addGeometry(Part.Circle(V(0, 0, 0), V(0, 0, 1), 10), False)

    doc.UnitSystem = "MKS (m, kg, s, °)"
    doc.recompute()
    return doc


def build_one_sheet(name, sheet_label, reference):
    """A block whose size comes from a sheet named Spreadsheet with the given label."""
    doc = App.newDocument(name)
    sheet = doc.addObject("Spreadsheet::Sheet", "Spreadsheet")
    sheet.Label = sheet_label
    sheet.set("A1", "size")
    sheet.set("B1", "=50 mm")
    sheet.setAlias("B1", "size")
    sheet.set("C1", "Block: cube size")
    doc.recompute()
    block = doc.addObject("Part::Box", "Block")
    block.Label = "Block"
    bind(block, Length=reference, Width=reference, Height=reference)
    doc.recompute()
    return doc


def check(doc, tag):
    """Log what each object is. True when no object is in error and the model is as intended."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    for o in doc.Objects:
        shape = Part.getShape(o)
        solids = len(shape.Solids) if not shape.isNull() else 0
        crafter_id = o.CrafterId if "CrafterId" in o.PropertiesList else ""
        say(tag, o.Name, o.TypeId, "solids", solids, "valid", shape.isValid() if solids else "-", crafter_id)
    say(tag, "unit system", doc.UnitSystem, "objects in error", broken)
    return not broken


try:
    say("freecad", ".".join(App.Version()[:3]))
    ok = True
    doc = build_broken()
    ok &= check(doc, "broken")
    ok &= len(doc.getObject("TwinBlocks").Shape.Solids) == 2 and not doc.getObject("BrokenPiece").Shape.isValid()
    doc.saveAs(os.path.join(OUT, "conventions_test.FCStd"))
    doc = build_one_sheet("ConventionsNoParams", "Dimensions", "Dimensions.size")
    ok &= check(doc, "no-params") and abs(doc.getObject("Block").Length.Value - 50) < 1e-9
    doc.saveAs(os.path.join(OUT, "conventions_no_params_test.FCStd"))
    doc = build_one_sheet("ConventionsSheetLabel", "Params", "Params.size")
    ok &= check(doc, "sheet-label") and abs(doc.getObject("Block").Length.Value - 50) < 1e-9
    doc.saveAs(os.path.join(OUT, "conventions_sheet_label_test.FCStd"))
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
