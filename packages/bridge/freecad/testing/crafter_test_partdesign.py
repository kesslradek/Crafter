# Test-only job: builds a tiny PartDesign model by script, for the stamp tests, until the PartDesign
# fixture exists. One Body holding a 40 x 20 mm rectangle sketch on the XY plane, padded 10 mm.
#
# Input: targetPath (a new path in a temporary folder, never under fixtures/). Saved headless, so
# the file has no interface data.
import os

import FreeCAD as App
import Part
import Sketcher

import crafter_common


def run(job):
    """Build the one-body PartDesign model and save it to targetPath."""
    target = os.path.realpath(job["input"]["targetPath"])
    if os.path.exists(target) or os.sep + "fixtures" + os.sep in target:
        raise crafter_common.JobFailure("bad-target", "The model must be saved to a new temporary path.")
    doc = App.newDocument("partdesign_test")
    try:
        body = doc.addObject("PartDesign::Body", "Body")
        sketch = body.newObject("Sketcher::SketchObject", "Sketch")
        sketch.AttachmentSupport = (doc.getObject("XY_Plane"), [""])
        corners = [App.Vector(0, 0, 0), App.Vector(40, 0, 0), App.Vector(40, 20, 0), App.Vector(0, 20, 0)]
        for i in range(4):
            sketch.addGeometry(Part.LineSegment(corners[i], corners[(i + 1) % 4]), False)
        for i in range(4):
            sketch.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % 4, 1))
        pad = body.newObject("PartDesign::Pad", "Pad")
        pad.Profile = sketch
        pad.Length = 10
        doc.recompute()
        doc.saveAs(target)
        return {"targetPath": target, "volumeMm3": body.Shape.Volume}
    finally:
        App.closeDocument(doc.Name)
