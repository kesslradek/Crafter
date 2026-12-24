"""Build the repeats fixtures headless: a part repeated in every way guidelines 7.1 forbids.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd repeats_build.py
Writes repeats_test.FCStd, repeats_copy_test.FCStd and build.log into the folder. build.log must
end with "OK". Do not rename this file to a Python module name (spike S1).

repeats_test.FCStd, a slatted lamp screen with one source object per kind of repeat:
  Slat    + SlatLink        App::Link to the slat (Std_LinkMake)
  Rung    + Array           Draft ortho array, three copies, plain shape (Draft_OrthoArray)
  Peg     + Array001        Draft ortho array of links, three copies (Draft_OrthoArray, link array)
  Finial  + Clone           Draft clone (Draft_Clone); Draft names it Clone
          SlatBinder        PartDesign SubShapeBinder of the slat, outside any body
  Bracket + BracketMirror   Part mirror (Part_Mirror)
  FootRail                  one PartDesign Body whose LinearPattern makes four separate feet
  PairLeft, PairRight + Pair   Part compound of two boxes (Part_Compound)
  Spacer  (CrafterId P-001) + SpacerCopy   simple copy (Part_SimpleCopy): a new static solid
          + SpacerLink      App::Link to a part that carries an ID
repeats_copy_test.FCStd: Spacer with P-001 copied as a whole object (copy and paste, or
  Edit > Duplicate selection), which copies the CrafterId too.
Every dimension comes from the Params sheet. Nothing is placed by hand except the copies'
offsets, which are what a repeat is for.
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
    ("slat_length", "400 mm", "Screen slat: length"),
    ("slat_width", "30 mm", "Screen slat: width"),
    ("slat_thickness", "10 mm", "Screen slat: thickness"),
    ("pitch", "50 mm", "Distance between repeated pieces"),
    ("rung_size", "20 mm", "Rung: square section"),
    ("rung_length", "200 mm", "Rung: length"),
    ("peg_d", "12 mm", "Peg: diameter"),
    ("peg_length", "40 mm", "Peg: length"),
    ("finial_d", "40 mm", "Finial ball: diameter"),
    ("bracket_size", "60 mm", "Corner bracket: leg length"),
    ("bracket_thickness", "15 mm", "Corner bracket: thickness"),
    ("foot_size", "25 mm", "Foot under the rail: square size"),
    ("foot_height", "15 mm", "Foot under the rail: height"),
    ("spacer_size", "30 mm", "Spacer block: cube size"),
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


def box(doc, name, label, **expressions):
    """A Part::Box with its sizes and position bound to expressions."""
    obj = doc.addObject("Part::Box", name)
    obj.Label = label
    bind(obj, **expressions)
    return obj


def give_id(obj, crafter_id):
    """Add the CrafterId property the way Crafter's stamp does."""
    obj.addProperty("App::PropertyString", "CrafterId", "Crafter", "Permanent part ID. Never reuse or renumber.")
    obj.CrafterId = crafter_id


def foot_rail(doc):
    """A PartDesign Body whose pattern makes four feet that do not touch: one body, four solids."""
    body = doc.addObject("PartDesign::Body", "FootRail")
    body.Label = "Foot rail"
    body.setExpression(".Placement.Base.y", "-4 * Params.pitch")
    plane = [o for o in body.Origin.OriginFeatures if o.Role == "XY_Plane"][0]
    axis = [o for o in body.Origin.OriginFeatures if o.Role == "X_Axis"][0]
    sketch = body.newObject("Sketcher::SketchObject", "FootSketch")
    sketch.AttachmentSupport = [(plane, "")]
    sketch.MapMode = "FlatFace"
    pts = [V(0, 0, 0), V(10, 0, 0), V(10, 10, 0), V(0, 10, 0)]
    for i in range(4):
        sketch.addGeometry(Part.LineSegment(pts[i], pts[(i + 1) % 4]), False)
    for i in range(4):
        sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
    for c in (("Horizontal", 0), ("Horizontal", 2), ("Vertical", 1), ("Vertical", 3)):
        sketch.addConstraint(Sketcher.Constraint(*c))
    sketch.addConstraint(Sketcher.Constraint("Coincident", 0, 1, -1, 1))
    w = sketch.addConstraint(Sketcher.Constraint("DistanceX", 0, 1, 0, 2, 10))
    sketch.renameConstraint(w, "foot_x")
    h = sketch.addConstraint(Sketcher.Constraint("DistanceY", 1, 1, 1, 2, 10))
    sketch.renameConstraint(h, "foot_y")
    sketch.setExpression(".Constraints.foot_x", "Params.foot_size")
    sketch.setExpression(".Constraints.foot_y", "Params.foot_size")
    pad = body.newObject("PartDesign::Pad", "FootPad")
    pad.Profile = sketch
    pad.setExpression("Length", "Params.foot_height")
    doc.recompute()
    pattern = body.newObject("PartDesign::LinearPattern", "FootPattern")
    pattern.Originals = [pad]
    pattern.Direction = (axis, [""])
    pattern.setExpression("Length", "3 * Params.pitch")
    pattern.Occurrences = 4
    body.Tip = pattern
    return body


def build_screen():
    """The screen with one source object per kind of repeat. Returns the document."""
    import Draft

    doc = App.newDocument("Repeats")
    doc.Label = "Repeats test"
    params_sheet(doc)
    doc.recompute()

    slat = box(doc, "Slat", "Slat", Length="Params.slat_length", Width="Params.slat_width", Height="Params.slat_thickness")
    link = doc.addObject("App::Link", "SlatLink")
    link.Label = "Slat (link)"
    link.LinkedObject = slat
    link.setExpression(".Placement.Base.y", "Params.pitch")

    rung = box(doc, "Rung", "Rung", Length="Params.rung_size", Width="Params.rung_size", Height="Params.rung_length",
               Placement__Base__y="2 * Params.pitch")
    doc.recompute()
    rungs = Draft.make_ortho_array(rung, v_x=V(50, 0, 0), v_y=V(0, 0, 0), v_z=V(0, 0, 0), n_x=3, n_y=1, n_z=1, use_link=False)
    rungs.Label = "Rungs (array)"
    rungs.setExpression(".IntervalX.x", "Params.pitch")
    rungs.setExpression(".Placement.Base.x", "Params.slat_length")
    doc.recompute()

    peg = doc.addObject("Part::Cylinder", "Peg")
    peg.Label = "Peg"
    bind(peg, Radius="Params.peg_d / 2", Height="Params.peg_length", Placement__Base__y="3 * Params.pitch")
    doc.recompute()
    pegs = Draft.make_ortho_array(peg, v_x=V(50, 0, 0), v_y=V(0, 0, 0), v_z=V(0, 0, 0), n_x=3, n_y=1, n_z=1, use_link=True)
    pegs.Label = "Pegs (link array)"
    pegs.setExpression(".IntervalX.x", "Params.pitch")
    pegs.setExpression(".Placement.Base.x", "Params.slat_length")
    doc.recompute()

    finial = doc.addObject("Part::Sphere", "Finial")
    finial.Label = "Finial"
    bind(finial, Radius="Params.finial_d / 2", Placement__Base__x="-2 * Params.pitch", Placement__Base__z="Params.finial_d / 2")
    doc.recompute()
    clone = Draft.make_clone(finial)
    clone.Label = "Finial (clone)"
    clone.setExpression(".Placement.Base.x", "-Params.pitch")
    doc.recompute()

    # A SubShapeBinder outside any body: a live copy of the slat's shape (PartDesign_SubShapeBinder).
    binder = doc.addObject("PartDesign::SubShapeBinder", "SlatBinder")
    binder.Label = "Slat (binder)"
    binder.Support = [(slat, ("",))]
    doc.recompute()

    bracket = box(doc, "Bracket", "Bracket", Length="Params.bracket_size", Width="Params.bracket_thickness",
                  Height="Params.bracket_size", Placement__Base__x="-Params.bracket_size - Params.pitch",
                  Placement__Base__y="2 * Params.pitch")
    mirror = doc.addObject("Part::Mirroring", "BracketMirror")
    mirror.Label = "Bracket (mirror)"
    mirror.Source = bracket
    mirror.Normal = V(1, 0, 0)
    mirror.Base = V(0, 0, 0)

    foot_rail(doc)

    # Part > Compound > Make compound: two boxes grouped into one object.
    left = box(doc, "PairLeft", "Pair, left", Length="Params.spacer_size", Width="Params.spacer_size",
               Height="Params.spacer_size", Placement__Base__y="-4 * Params.pitch", Placement__Base__x="-4 * Params.pitch")
    right = box(doc, "PairRight", "Pair, right", Length="Params.spacer_size", Width="Params.spacer_size",
                Height="Params.spacer_size", Placement__Base__y="-4 * Params.pitch", Placement__Base__x="-3 * Params.pitch")
    pair = doc.addObject("Part::Compound", "Pair")
    pair.Label = "Pair (compound)"
    pair.Links = [left, right]

    spacer = box(doc, "Spacer", "Spacer", Length="Params.spacer_size", Width="Params.spacer_size",
                 Height="Params.spacer_size", Placement__Base__y="-2 * Params.pitch")
    give_id(spacer, "P-001")
    doc.recompute()
    # What Part > Create a copy > Create simple copy does: a new Part::Feature holding a copy of
    # the shape, with no link to the source and none of its custom properties.
    copy = doc.addObject("Part::Feature", "SpacerCopy")
    copy.Label = "Spacer (simple copy)"
    shape = spacer.Shape.copy()
    shape.translate(V(100, 0, 0))
    copy.Shape = shape
    spacer_link = doc.addObject("App::Link", "SpacerLink")
    spacer_link.Label = "Spacer (link)"
    spacer_link.LinkedObject = spacer
    spacer_link.setExpression(".Placement.Base.x", "-2 * Params.pitch")
    doc.recompute()
    return doc


def build_copy():
    """A spacer with P-001 copied as a whole object, ID included. Returns the document."""
    doc = App.newDocument("RepeatsCopy")
    doc.Label = "Repeats copy test"
    sheet = doc.addObject("Spreadsheet::Sheet", "Params")
    sheet.set("A1", "spacer_size")
    sheet.set("B1", "=30 mm")
    sheet.setAlias("B1", "spacer_size")
    sheet.set("C1", "Spacer block: cube size")
    doc.recompute()
    spacer = box(doc, "Spacer", "Spacer", Length="Params.spacer_size", Width="Params.spacer_size", Height="Params.spacer_size")
    give_id(spacer, "P-001")
    doc.recompute()
    # What copy and paste, or Edit > Duplicate selection, does: the object with all its properties.
    duplicate = doc.copyObject(spacer, False)
    duplicate.Label = "Spacer (duplicate)"
    duplicate.setExpression(".Placement.Base.x", "2 * Params.spacer_size")
    doc.recompute()
    return doc


def check(doc, tag):
    """Log every object's type, solid count and validity. True when nothing is in error."""
    doc.recompute()
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    for o in doc.Objects:
        shape = Part.getShape(o)
        solids = len(shape.Solids) if not shape.isNull() else 0
        crafter_id = o.CrafterId if "CrafterId" in o.PropertiesList else ""
        say(tag, o.Name, o.TypeId, "solids", solids, "valid", shape.isValid() if solids else "-", crafter_id)
    say(tag, "objects in error", broken)
    return not broken


try:
    say("freecad", ".".join(App.Version()[:3]))
    screen = build_screen()
    ok = check(screen, "screen")
    screen.saveAs(os.path.join(OUT, "repeats_test.FCStd"))
    duplicate = build_copy()
    ok &= check(duplicate, "copy")
    duplicate.saveAs(os.path.join(OUT, "repeats_copy_test.FCStd"))
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
