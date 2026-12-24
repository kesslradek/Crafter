# The stamp job (guidelines 7.2 and 7.3, roadmap V1.4, D7): sets a permanent CrafterId on named
# objects, or clears it from a named object, on a working copy of a model, and saves the result
# to a new path. It never opens the owner's file: the Node side copies the file to workingPath
# first, and swaps the result into place only after this job has verified it.
#
# Job input (job["input"]):
#   workingPath     absolute path of the working copy, a .FCStd; opened, never saved
#   outputPath      absolute path of the file to write; must not exist; ends in .FCStd
#   expectedSha256  SHA-256 the working copy must have (the hash from the last import)
#   operations      list of {"op": "set", "objectName", "crafterId"} or {"op": "clear", "objectName"}
#   interfaceData   "carry-over": copy the original's interface entries (GuiDocument.xml and the
#                   files after it) into the output unchanged (crafter_fcstd_zip); "drop": keep
#                   FreeCAD's headless save as it is, without them
#
# All or nothing. Every operation is checked before any is applied; one refusal and nothing is
# written. After applying: recompute, then validate (no object in error, geometry of every shape
# object unchanged, every object with a CrafterId exactly one valid solid, no duplicate ID the
# operations made (one the model already had may stay, see worsened_duplicates), the IDs exactly
# what the operations imply). Then save with saveCopy() (saveAs() would rename the
# document after the output file), close, reopen the written file and read the IDs back.
#
# A stamped property is added as the hex pendant fixture's generator adds it: App::PropertyString
# named CrafterId in group "Crafter" with the same tooltip. Clearing removes the property.

import os
import re
import time

import FreeCAD as App

import crafter_common
import crafter_fcstd_zip
import crafter_model

# A part code (guidelines 6.3): P-, then at least three digits, never P-000; past 999 the number
# widens with no leading zero. The same pattern as packages/schema, repeated because the bridge
# does not depend on the database.
PART_CODE = re.compile(r"^P-(?!000$)(\d{3}|[1-9]\d{3,})$")
PROPERTY = "CrafterId"
PROPERTY_TYPE = "App::PropertyString"
PROPERTY_GROUP = "Crafter"
PROPERTY_DOC = "Permanent part ID. Never reuse or renumber."
INTERFACE_MODES = ("carry-over", "drop")
# Tolerances for "the geometry did not change": far above the 1.2e-9 mm seen between a shape
# stored by FreeCAD 1.1.3 and the same shape recomputed by 26.3, far below any real edit.
LENGTH_TOLERANCE_MM = 1e-6
RELATIVE_TOLERANCE = 1e-9


def _invalid(field, message):
    """A typed failure for bad job input."""
    return crafter_common.JobFailure("invalid-input", message, {"field": field})


def _read_input(spec):
    """Check the job input's shape and return (working, output, sha, operations, interface mode)."""
    working, output = spec.get("workingPath"), spec.get("outputPath")
    if not isinstance(working, str) or not os.path.isabs(working):
        raise _invalid("workingPath", "workingPath must be an absolute path.")
    if not isinstance(output, str) or not os.path.isabs(output) or not output.lower().endswith(".fcstd"):
        raise _invalid("outputPath", "outputPath must be an absolute path ending in .FCStd.")
    if os.path.exists(output) or os.path.realpath(output) == os.path.realpath(working):
        raise _invalid("outputPath", "outputPath must be a new file.")
    sha = spec.get("expectedSha256")
    if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{64}", sha):
        raise _invalid("expectedSha256", "expectedSha256 must be 64 lowercase hex digits.")
    mode = spec.get("interfaceData")
    if mode not in INTERFACE_MODES:
        raise _invalid("interfaceData", f"interfaceData must be one of {', '.join(INTERFACE_MODES)}.")
    operations = spec.get("operations")
    if not isinstance(operations, list) or not operations:
        raise _invalid("operations", "operations must be a non-empty list.")
    for index, op in enumerate(operations):
        kind = op.get("op") if isinstance(op, dict) else None
        if kind not in ("set", "clear") or not isinstance(op.get("objectName"), str) or not op["objectName"]:
            raise _invalid(f"operations[{index}]", "Each operation is set (objectName, crafterId) or clear (objectName).")
        if kind == "set" and not isinstance(op.get("crafterId"), str):
            raise _invalid(f"operations[{index}].crafterId", "A set operation needs a crafterId.")
    return working, output, sha, operations, mode


def _open(path):
    """Open the working copy as a document, or fail with a typed reason."""
    if not os.path.isfile(path):
        raise crafter_common.JobFailure("model-not-found", f"No model file at {path}.", {"modelPath": path})
    try:
        return App.openDocument(path)
    except Exception as error:
        raise crafter_common.JobFailure("model-unreadable", f"FreeCAD could not open the model: {error}", {"modelPath": path})


def _ids(doc):
    """Object name -> CrafterId (as text) of every object that carries the property."""
    return {o.Name: str(getattr(o, PROPERTY)) for o in doc.Objects if hasattr(o, PROPERTY)}


def _not_up_to_date(doc, states):
    """Names of objects whose state contains any of the given words, sorted."""
    return sorted(o.Name for o in doc.Objects if any(s in o.State for s in states))


def refusals(doc, operations):
    """Every reason an operation cannot be applied to the document as it is. Empty when all can.

    Codes are checked against the IDs the document has before any operation: a code on another
    object is refused even when that object is cleared in the same call.
    """
    ids = _ids(doc)
    holders = {}
    for name, crafter_id in ids.items():
        holders.setdefault(crafter_id, []).append(name)
    found = []
    seen_objects, seen_codes = set(), set()
    for index, op in enumerate(operations):
        name = op["objectName"]
        refusal = {"index": index, "op": op["op"], "objectName": name}
        if name in seen_objects:
            found.append({**refusal, "reason": "repeated-object"})
            continue
        seen_objects.add(name)
        obj = doc.getObject(name)
        if obj is None:
            found.append({**refusal, "reason": "object-not-found"})
            continue
        existing = ids.get(name)
        if op["op"] == "clear":
            if existing is None:
                found.append({**refusal, "reason": "no-id"})
            continue
        code = op["crafterId"]
        refusal["crafterId"] = code
        if not PART_CODE.match(code):
            found.append({**refusal, "reason": "invalid-code"})
        elif code in seen_codes:
            found.append({**refusal, "reason": "repeated-code"})
        elif existing is not None and existing != code:
            found.append({**refusal, "reason": "already-stamped", "existingCrafterId": existing})
        elif any(holder != name for holder in holders.get(code, [])):
            found.append({**refusal, "reason": "code-in-use", "otherObjectNames": sorted(h for h in holders[code] if h != name)})
        seen_codes.add(code)
    return found


def apply(doc, operations):
    """Apply checked operations. Returns what each one did; a set of the code already there is a no-op."""
    applied = []
    for op in operations:
        obj = doc.getObject(op["objectName"])
        if op["op"] == "set":
            if hasattr(obj, PROPERTY) and str(getattr(obj, PROPERTY)) == op["crafterId"]:
                applied.append({"op": "set", "objectName": obj.Name, "crafterId": op["crafterId"], "changed": False})
                continue
            obj.addProperty(PROPERTY_TYPE, PROPERTY, PROPERTY_GROUP, PROPERTY_DOC)
            setattr(obj, PROPERTY, op["crafterId"])
            applied.append({"op": "set", "objectName": obj.Name, "crafterId": op["crafterId"], "changed": True})
        else:
            previous = str(getattr(obj, PROPERTY))
            if not obj.removeProperty(PROPERTY) or hasattr(obj, PROPERTY):
                raise crafter_common.JobFailure(
                    "operations-refused",
                    f"The CrafterId of {obj.Name} cannot be removed: it is not a property that was added to the object.",
                    {"refusals": [{"index": operations.index(op), "op": "clear", "objectName": obj.Name, "reason": "cannot-clear"}]},
                )
            applied.append({"op": "clear", "objectName": obj.Name, "crafterId": previous, "changed": True})
    return applied


def expected_ids(before, operations):
    """The object name -> CrafterId map the operations imply, from the map before them."""
    after = dict(before)
    for op in operations:
        if op["op"] == "set":
            after[op["objectName"]] = op["crafterId"]
        else:
            after.pop(op["objectName"], None)
    return after


def geometry_signature(obj):
    """What must not change when only an ID changes: counts, volume, area, centre and box of the shape."""
    shape = obj.Shape
    if shape is None or shape.isNull():
        return {"null": True}
    signature = {
        "counts": (len(shape.Solids), len(shape.Faces), len(shape.Edges), len(shape.Vertexes)),
        "lengthsMm": [],
        "relative": [],
    }
    m = crafter_model.measures(shape)
    if m is not None:
        box = m["axisAlignedBox"]
        signature["lengthsMm"] = list(box["minMm"]) + list(box["maxMm"]) + list(m["centreMm"] or [])
        signature["relative"] = [m["volumeMm3"], m["areaMm2"]]
    elif shape.BoundBox.isValid():
        b = shape.BoundBox
        signature["lengthsMm"] = [b.XMin, b.YMin, b.ZMin, b.XMax, b.YMax, b.ZMax]
    return signature


def _same_signature(a, b):
    """True when two geometry signatures agree within the tolerances above."""
    if a.get("null") or b.get("null"):
        return a.get("null") == b.get("null")
    if a["counts"] != b["counts"] or len(a["lengthsMm"]) != len(b["lengthsMm"]) or len(a["relative"]) != len(b["relative"]):
        return False
    if any(abs(x - y) > LENGTH_TOLERANCE_MM for x, y in zip(a["lengthsMm"], b["lengthsMm"])):
        return False
    return all(abs(x - y) <= RELATIVE_TOLERANCE * max(abs(x), abs(y), 1.0) for x, y in zip(a["relative"], b["relative"]))


def signatures(doc):
    """Geometry signature of every shape object, by name."""
    return {o.Name: geometry_signature(o) for o in doc.Objects if crafter_model.is_shape_object(o)}


def part_problems(doc):
    """Objects with a CrafterId that are not exactly one valid solid, with their problems."""
    found = []
    for obj in doc.Objects:
        if not hasattr(obj, PROPERTY):
            continue
        shape = obj.Shape if crafter_model.is_shape_object(obj) else None
        problems = crafter_model.shape_problems(shape)
        if problems:
            found.append({"objectName": obj.Name, "crafterId": str(getattr(obj, PROPERTY)), "problems": problems})
    return found


def duplicates(ids):
    """CrafterIds carried by more than one object, with those objects' names."""
    by_id = {}
    for name, crafter_id in ids.items():
        by_id.setdefault(crafter_id, []).append(name)
    return [{"crafterId": c, "objectNames": sorted(n)} for c, n in sorted(by_id.items()) if len(n) > 1]


def worsened_duplicates(before_ids, after_ids):
    """Duplicated IDs after the operations that the operations made: a new one, or one now carried
    by an object that did not carry it before.

    A duplicate the model already had and that the operations left alone, or reduced, is not the
    stamp's doing. Settling duplicated IDs one at a time (D7) must be able to clear one code's copies
    while another code is still on two objects; the import reports what remains.
    """
    holders = {}
    for name, crafter_id in before_ids.items():
        holders.setdefault(crafter_id, set()).add(name)
    return [d for d in duplicates(after_ids) if not set(d["objectNames"]) <= holders.get(d["crafterId"], set())]


def validate(doc, before_signatures, wanted, before_ids):
    """Recompute and check the document after the operations. Returns how many objects recomputed."""
    recomputed = doc.recompute()
    broken = _not_up_to_date(doc, ("Touched", "Invalid", "Error"))
    if broken:
        raise crafter_common.JobFailure(
            "recompute-failed", "After the change some objects are in error. Nothing was written.", {"objectNames": broken}
        )
    after = signatures(doc)
    changed = sorted(n for n, s in before_signatures.items() if n not in after or not _same_signature(s, after[n]))
    if changed:
        raise crafter_common.JobFailure(
            "geometry-changed",
            "Recomputing after the change moved or reshaped objects, and a stamp must not change geometry. Nothing was written.",
            {"objectNames": changed},
        )
    problems = part_problems(doc)
    if problems:
        listed = "; ".join(f"{p['objectName']} ({', '.join(p['problems'])})" for p in problems)
        raise crafter_common.JobFailure(
            "invalid-parts", f"Every object with a CrafterId must be exactly one valid solid: {listed}. Nothing was written.", {"parts": problems}
        )
    ids = _ids(doc)
    dups = worsened_duplicates(before_ids, ids)
    if dups:
        raise crafter_common.JobFailure(
            "duplicate-ids", "The same CrafterId would be on more than one object. Nothing was written.", {"duplicates": dups}
        )
    if ids != wanted:
        raise crafter_common.JobFailure(
            "verification-failed", "The IDs in the document are not what the operations imply. This is a bug in the bridge.", {"stage": "before-save"}
        )
    return recomputed


def verify_written(path, wanted, object_count):
    """Reopen the written file and check its IDs, object count and states. Closes it again."""
    doc = _open(path)
    try:
        ids = _ids(doc)
        broken = _not_up_to_date(doc, ("Invalid", "Error"))
        count = len(doc.Objects)
        problems = part_problems(doc)
    finally:
        App.closeDocument(doc.Name)
    if ids != wanted or broken or count != object_count or problems:
        raise crafter_common.JobFailure(
            "verification-failed",
            "The written file did not read back as expected. Nothing was replaced. This is a bug in the bridge.",
            {"stage": "reopen", "objectNames": broken + [p["objectName"] for p in problems]},
        )
    return ids


def run(job):
    """Run the stamp job. Returns the written file's hash and what was done."""
    started = time.monotonic()
    working, output, expected_sha, operations, mode = _read_input(job["input"])
    if not os.path.isfile(working):
        raise crafter_common.JobFailure("model-not-found", f"No model file at {working}.", {"modelPath": working})
    found_sha = crafter_common.sha256_of_file(working)
    if found_sha != expected_sha:
        raise crafter_common.JobFailure(
            "model-changed",
            "The model is not the file that was last imported. Import it again, then stamp.",
            {"stage": "in-job", "expectedSha256": expected_sha, "foundSha256": found_sha},
        )
    doc = _open(working)
    try:
        stale = _not_up_to_date(doc, ("Touched", "Invalid", "Error"))
        if stale:
            raise crafter_common.JobFailure(
                "model-stale",
                "Some objects were not recomputed when the model was last saved, so a stamp would change geometry. Open the model in FreeCAD, recompute (Ctrl+R), save, import again, then stamp.",
                {"objectNames": stale},
            )
        before = _ids(doc)
        refused = refusals(doc, operations)
        if refused:
            listed = "; ".join(f"{r['objectName']}: {r['reason']}" for r in refused)
            raise crafter_common.JobFailure("operations-refused", f"Nothing was changed. Refused: {listed}.", {"refusals": refused})
        before_signatures = signatures(doc)
        object_count = len(doc.Objects)
        applied = apply(doc, operations)
        if not any(a["changed"] for a in applied):
            # Every operation was a set of the code the object already has: nothing to write.
            return {
                "changed": False,
                "sha256": found_sha,
                "applied": applied,
                "recomputedCount": 0,
                "interfaceData": None,
                "partCount": len(before),
                "timingsMs": {"total": round((time.monotonic() - started) * 1000, 1)},
            }
        wanted = expected_ids(before, operations)
        recomputed = validate(doc, before_signatures, wanted, before)
        headless_dir = os.path.join(os.path.dirname(output), "headless")
        os.makedirs(headless_dir, exist_ok=False)
        headless = os.path.join(headless_dir, os.path.basename(output))
        # saveCopy, not saveAs: saveAs renames the document (its Label) after the new file.
        doc.saveCopy(headless)
    finally:
        App.closeDocument(doc.Name)
    present = crafter_fcstd_zip.interface_entries(working)
    if mode == "carry-over":
        carried = crafter_fcstd_zip.carry_over(working, headless, output)
        os.remove(headless)
    else:
        carried = []
        crafter_fcstd_zip.move_into_place(headless, output)
    os.rmdir(headless_dir)
    verify_written(output, wanted, object_count)
    if carried and not crafter_fcstd_zip.entries_equal(working, output, carried):
        raise crafter_common.JobFailure(
            "verification-failed", "The interface data in the written file differs from the original's. This is a bug in the bridge.", {"stage": "interface-data"}
        )
    return {
        "changed": True,
        "sha256": crafter_common.sha256_of_file(output),
        "applied": applied,
        "recomputedCount": int(recomputed or 0),
        "interfaceData": {"mode": mode, "entriesInModel": len(present), "entriesCarried": len(carried)},
        "partCount": len(wanted),
        "timingsMs": {"total": round((time.monotonic() - started) * 1000, 1)},
    }
