# Test-only job: makes a variant of a model for a test, with a FreeCAD script, never by editing
# the file's contents by hand (guidelines 10.7).
#
# Input: sourcePath (a temporary copy, never a fixture), targetPath (a new path), changes: a list
# of {"op": "set-crafter-id", "objectName", "crafterId"} or {"op": "set-parameter", "alias",
# "expression"}. Opens the source, applies the changes, recomputes, and saves under targetPath
# with saveAs(), which leaves the source file untouched (spike S1).
import os

import FreeCAD as App

import crafter_common


def run(job):
    spec = job["input"]
    source, target = os.path.realpath(spec["sourcePath"]), os.path.realpath(spec["targetPath"])
    if source == target or os.path.exists(target):
        raise crafter_common.JobFailure("bad-target", "The variant must be saved to a new path.")
    if os.sep + "fixtures" + os.sep in source:
        raise crafter_common.JobFailure("fixture-source", "Variants are made from temporary copies only.")
    doc = App.openDocument(source)
    try:
        for change in spec["changes"]:
            if change["op"] == "set-crafter-id":
                doc.getObject(change["objectName"]).CrafterId = change["crafterId"]
            elif change["op"] == "set-parameter":
                sheet = doc.getObject("Params")
                sheet.set(sheet.getCellFromAlias(change["alias"]), "=" + change["expression"])
            else:
                raise crafter_common.JobFailure("bad-change", f"Unknown change {change['op']!r}.")
        doc.recompute()
        broken = [o.Name for o in doc.Objects if "Invalid" in o.State or "Error" in o.State]
        if broken:
            raise crafter_common.JobFailure("recompute-failed", "Objects in error after recompute.", {"objects": broken})
        doc.saveAs(target)
    finally:
        App.closeDocument(doc.Name)
    return {"targetPath": target}
