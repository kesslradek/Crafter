# The import job (guidelines 7.2): reads a .FCStd without changing it and writes geometry.json
# into the output folder the job names (in a real library, the design's derived/ folder).
#
# Job input (job["input"]):
#   modelPath   absolute path of the .FCStd; opened, never saved
#   outputDir   absolute path of the folder to write into; created when missing
#
# Fails with a crafter_common.JobFailure (typed for the wrapper) when the model is missing or
# cannot be opened, when two objects carry the same CrafterId (guidelines 7.4), or when the
# model file's bytes change while the job runs.
#
# The model's stored shapes are read as saved, without a recompute: that is what the owner sees in
# FreeCAD. Objects whose state is not up to date on opening are listed in staleObjectNames.

import json
import os
import time

import FreeCAD as App

import crafter_common
import crafter_model

GEOMETRY_SCHEMA_VERSION = 1
GEOMETRY_FILE = "geometry.json"


def _write_json_atomically(path, data):
    """Write JSON under a temporary name, then rename it into place."""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp, path)


def _id_sort_key(crafter_id):
    """Order P-002 before P-010 and P-999 before P-1000."""
    return (len(crafter_id), crafter_id)


def _open(model_path):
    """Open the model as a document, or fail with a typed reason."""
    if not os.path.isfile(model_path):
        raise crafter_common.JobFailure("model-not-found", f"No model file at {model_path}.", {"modelPath": model_path})
    try:
        return App.openDocument(model_path)
    except Exception as error:
        raise crafter_common.JobFailure(
            "model-unreadable", f"FreeCAD could not open {model_path}: {error}", {"modelPath": model_path}
        )


def _duplicates(part_objects):
    """CrafterIds carried by more than one object, with the names of those objects."""
    by_id = {}
    for obj in part_objects:
        by_id.setdefault(str(obj.CrafterId), []).append(obj.Name)
    return [
        {"crafterId": crafter_id, "objectNames": names}
        for crafter_id, names in sorted(by_id.items(), key=lambda item: _id_sort_key(item[0]))
        if len(names) > 1
    ]


def _shape_of(obj):
    """The object's shape, or None for an object without one."""
    return obj.Shape if crafter_model.is_shape_object(obj) else None


def describe_part(obj, size_function):
    """Everything geometry.json says about one part."""
    shape = _shape_of(obj)
    m = crafter_model.measures(shape, size_function)
    return {
        "crafterId": str(obj.CrafterId),
        "objectName": obj.Name,
        "label": obj.Label,
        "typeId": obj.TypeId,
        "problems": crafter_model.shape_problems(shape),
        "hints": crafter_model.hints(obj),
        "measures": crafter_model.output_measures(m),
        "shapeFingerprint": crafter_model.shape_fingerprint(m) if m is not None else None,
        "placementFingerprint": crafter_model.placement_fingerprint(m) if m is not None else None,
    }


def describe_unlinked(obj, size_function):
    """What geometry.json says about a solid that looks like a part but has no CrafterId."""
    m = crafter_model.measures(obj.Shape, size_function)
    return {
        "objectName": obj.Name,
        "label": obj.Label,
        "typeId": obj.TypeId,
        "measures": crafter_model.output_measures(m),
        "shapeFingerprint": crafter_model.shape_fingerprint(m),
    }


def read_document(doc, size_function=None):
    """Parts, unlinked solids, helper count, stale objects and parameters of an open document."""
    part_objects = [o for o in doc.Objects if hasattr(o, "CrafterId")]
    duplicates = _duplicates(part_objects)
    if duplicates:
        listed = "; ".join(f"{d['crafterId']} on {', '.join(d['objectNames'])}" for d in duplicates)
        raise crafter_common.JobFailure(
            "duplicate-ids",
            f"The same CrafterId is on more than one object: {listed}. Decide which object keeps the code.",
            {"duplicates": duplicates},
        )
    consumed = crafter_model.consumed_object_names(doc)
    unlinked, helpers = [], 0
    for obj in doc.Objects:
        if hasattr(obj, "CrafterId") or not crafter_model.is_shape_object(obj):
            continue
        if obj.Name not in consumed and not crafter_model.shape_problems(obj.Shape):
            unlinked.append(obj)
        else:
            helpers += 1
    parts = sorted(
        (describe_part(o, size_function) for o in part_objects),
        key=lambda p: _id_sort_key(p["crafterId"]),
    )
    return {
        "parts": parts,
        "unlinkedSolids": sorted((describe_unlinked(o, size_function) for o in unlinked), key=lambda u: u["objectName"]),
        "helperCount": helpers,
        "staleObjectNames": sorted(o.Name for o in doc.Objects if any(s in o.State for s in ("Touched", "Invalid", "Error"))),
        "parameters": crafter_model.parameters(doc),
    }


def run(job, size_function=None):
    """Run the import job. Returns the small summary that goes into the result file."""
    started = time.monotonic()
    spec = job["input"]
    model_path = spec["modelPath"]
    output_dir = spec["outputDir"]
    if not os.path.isfile(model_path):
        raise crafter_common.JobFailure("model-not-found", f"No model file at {model_path}.", {"modelPath": model_path})
    sha_before = crafter_common.sha256_of_file(model_path)
    doc = _open(model_path)
    opened = time.monotonic()
    try:
        content = read_document(doc, size_function)
        document_name = doc.Name
        object_count = len(doc.Objects)
    finally:
        App.closeDocument(doc.Name)
    read = time.monotonic()
    sha_after = crafter_common.sha256_of_file(model_path)
    if sha_after != sha_before:
        raise crafter_common.JobFailure(
            "model-changed",
            "The model file changed while it was being read. Save it in FreeCAD and import again.",
            {"sha256Before": sha_before, "sha256After": sha_after},
        )
    version = [str(x) for x in App.Version()]
    geometry = {
        "schemaVersion": GEOMETRY_SCHEMA_VERSION,
        "model": {
            "sha256": sha_before,
            "fileName": os.path.basename(model_path),
            "documentName": document_name,
            "objectCount": object_count,
        },
        "freecad": {"version": version, "majorMinor": f"{version[0]}.{version[1]}"},
    }
    geometry.update(content)
    os.makedirs(output_dir, exist_ok=True)
    _write_json_atomically(os.path.join(output_dir, GEOMETRY_FILE), geometry)
    written = time.monotonic()
    return {
        "geometryFile": GEOMETRY_FILE,
        "modelSha256": sha_before,
        "partCount": len(content["parts"]),
        "unlinkedCount": len(content["unlinkedSolids"]),
        "timingsMs": {
            "open": round((opened - started) * 1000, 1),
            "read": round((read - opened) * 1000, 1),
            "write": round((written - read) * 1000, 1),
        },
    }
