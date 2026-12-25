# The import job (guidelines 7.2): reads a .FCStd without changing it and writes geometry.json
# and parts.glb into the output folder the job names (in a real library, the design's derived/
# folder). Both are written under temporary names and renamed at the end, parts.glb first, so a
# failed job leaves the previous pair in place.
#
# Job input (job["input"]):
#   modelPath     absolute path of the .FCStd; opened, never saved
#   outputDir     absolute path of the folder to write into; created when missing
#   tessellation  {"linearDeflectionMm": number > 0, "angularDeflectionRad": number > 0}, for parts.glb; set by the caller, never
#                 taken from a FreeCAD preference
#
# What is a part, an unlinked solid, an unsupported object or a helper: crafter_model.classify.
# The model-convention checks ("check my model"): crafter_checks.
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

import crafter_checks
import crafter_common
import crafter_glb
import crafter_model
import crafter_size

GEOMETRY_SCHEMA_VERSION = 2
GEOMETRY_FILE = "geometry.json"
GLB_FILE = "parts.glb"


def _write_json(path, data):
    """Write JSON, one item per line, with a final newline."""
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=1, ensure_ascii=False)
        handle.write("\n")


def _deflection(spec, field):
    """One tessellation deflection from the job input, which must be a positive number."""
    try:
        value = float(spec["tessellation"][field])
    except (KeyError, TypeError, ValueError):
        value = 0.0
    if not value > 0:
        raise crafter_common.JobFailure(
            "invalid-input", f"tessellation.{field} must be a positive number.", {"field": f"tessellation.{field}"}
        )
    return value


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


def describe_part(obj):
    """Everything geometry.json says about one part."""
    shape = _shape_of(obj)
    m = crafter_model.measures(shape, crafter_size.finished_size)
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


def describe_unlinked(obj):
    """What geometry.json says about a solid that looks like a part but has no CrafterId."""
    m = crafter_model.measures(obj.Shape, crafter_size.finished_size)
    return {
        "objectName": obj.Name,
        "label": obj.Label,
        "typeId": obj.TypeId,
        "measures": crafter_model.output_measures(m),
        "shapeFingerprint": crafter_model.shape_fingerprint(m),
    }


def describe_unsupported(obj, reason, sources, solid_count):
    """What geometry.json says about an object Crafter cannot use as a part (roadmap V1 D2)."""
    return {
        "objectName": obj.Name,
        "label": obj.Label,
        "typeId": obj.TypeId,
        "reason": reason,
        "sourceObjectNames": sources,
        "solidCount": solid_count,
    }


def _trusted_boxes(parts, unlinked, untrusted_names):
    """Axis-aligned boxes of the parts and unlinked solids whose position Crafter can trust."""
    boxes = []
    for entry in parts + unlinked:
        if entry["objectName"] in untrusted_names or entry["measures"] is None:
            continue
        boxes.append(entry["measures"]["axisAlignedBox"])
    return boxes


def read_document(doc):
    """Parts, unlinked solids, unsupported objects, findings, helpers, stale objects, parameters."""
    groups = crafter_model.classify(doc)
    part_objects = groups["parts"]
    duplicates = _duplicates(part_objects)
    if duplicates:
        listed = "; ".join(f"{d['crafterId']} on {', '.join(d['objectNames'])}" for d in duplicates)
        raise crafter_common.JobFailure(
            "duplicate-ids",
            f"The same CrafterId is on more than one object: {listed}. Decide which object keeps the code.",
            {"duplicates": duplicates},
        )
    parts = sorted(
        (describe_part(o) for o in part_objects),
        key=lambda p: _id_sort_key(p["crafterId"]),
    )
    unlinked = sorted((describe_unlinked(o) for o in groups["unlinked"]), key=lambda u: u["objectName"])
    unsupported = sorted(
        (describe_unsupported(*entry) for entry in groups["unsupported"]),
        key=lambda u: u["objectName"],
    )
    params = crafter_model.parameters(doc)
    findings = []
    for obj in part_objects:
        findings += crafter_checks.part_findings(obj)
    for obj in groups["unlinked"]:
        findings += crafter_checks.unlinked_findings(obj)
    for obj in groups["emptyBodies"]:
        findings.append(crafter_checks.finding("body-without-solid", objectName=obj.Name))
    findings += crafter_checks.params_findings(doc, params)
    findings += crafter_checks.literal_findings(doc, params)
    findings += crafter_checks.unit_system_findings(doc)
    untrusted = {f["objectName"] for f in findings if f["code"] in ("id-inside-body", "placed-by-container")}
    findings += crafter_checks.z_findings(_trusted_boxes(parts, unlinked, untrusted))
    return {
        "parts": parts,
        "unlinkedSolids": unlinked,
        "helperCount": groups["helperCount"],
        "staleObjectNames": sorted(o.Name for o in doc.Objects if any(s in o.State for s in ("Touched", "Invalid", "Error"))),
        "parameters": params,
        "unsupportedObjects": unsupported,
        "conventionFindings": crafter_checks.sorted_findings(findings),
    }


def run(job):
    """Run the import job. Returns the small summary that goes into the result file."""
    started = time.monotonic()
    spec = job["input"]
    model_path = spec["modelPath"]
    output_dir = spec["outputDir"]
    deflection = _deflection(spec, "linearDeflectionMm")
    angular = _deflection(spec, "angularDeflectionRad")
    if not os.path.isfile(model_path):
        raise crafter_common.JobFailure("model-not-found", f"No model file at {model_path}.", {"modelPath": model_path})
    sha_before = crafter_common.sha256_of_file(model_path)
    doc = _open(model_path)
    opened = time.monotonic()
    try:
        content = read_document(doc)
        document_name = doc.Name
        object_count = len(doc.Objects)
        # Shapes for the mesh, in the order of geometry.json; a part without a solid gets no node.
        # Then the unlinked solids, by object name as geometry.json lists them (D24).
        by_id = {str(o.CrafterId): o for o in doc.Objects if crafter_model.is_part(o)}
        mesh_parts = [(p["crafterId"], by_id[p["crafterId"]].Shape) for p in content["parts"] if p["measures"] is not None]
        mesh_unlinked = [(u["objectName"], doc.getObject(u["objectName"]).Shape) for u in content["unlinkedSolids"]]
        read = time.monotonic()
        os.makedirs(output_dir, exist_ok=True)
        glb_tmp = os.path.join(output_dir, GLB_FILE + ".tmp")
        mesh = crafter_glb.write_glb(glb_tmp, mesh_parts, deflection, mesh_unlinked, angular_deflection_rad=angular)
    finally:
        App.closeDocument(doc.Name)
    meshed = time.monotonic()
    sha_after = crafter_common.sha256_of_file(model_path)
    if sha_after != sha_before:
        os.remove(glb_tmp)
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
        "mesh": {
            "file": GLB_FILE,
            "linearDeflectionMm": deflection,
            "angularDeflectionRad": angular,
            "nodeCount": mesh["nodeCount"],
        },
    }
    geometry.update(content)
    geometry_tmp = os.path.join(output_dir, GEOMETRY_FILE + ".tmp")
    _write_json(geometry_tmp, geometry)
    os.replace(glb_tmp, os.path.join(output_dir, GLB_FILE))
    os.replace(geometry_tmp, os.path.join(output_dir, GEOMETRY_FILE))
    written = time.monotonic()
    return {
        "geometryFile": GEOMETRY_FILE,
        "glbFile": GLB_FILE,
        "glb": mesh,
        "modelSha256": sha_before,
        "partCount": len(content["parts"]),
        "unlinkedCount": len(content["unlinkedSolids"]),
        "unsupportedCount": len(content["unsupportedObjects"]),
        "findingCount": len(content["conventionFindings"]),
        "timingsMs": {
            "open": round((opened - started) * 1000, 1),
            "read": round((read - opened) * 1000, 1),
            "mesh": round((meshed - read) * 1000, 1),
            "write": round((written - meshed) * 1000, 1),
        },
    }
