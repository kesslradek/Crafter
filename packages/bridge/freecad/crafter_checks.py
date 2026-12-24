# The model-convention checks of the import job ("check my model", guidelines 7.1; roadmap V1.5,
# V1.6). Each finding is a dict with a closed-set code, a severity and the object, cell or property
# it concerns. No sentence is written here: the interface words each code (bridge README).
#
# Severity:
#   blocking  Crafter cannot work with this: a part's size, shape or position would be wrong.
#   warning   It works, but the owner will regret it: a parameter change, a re-import or a cut
#             list will not do what the owner expects.
#
# What is checked is listed in SEVERITY. What is not checked, and why, is in the bridge README.

import crafter_model
from crafter_common import rounded

SEVERITY = {
    "part-no-solid": "blocking",
    "part-several-solids": "blocking",
    "part-invalid-shape": "blocking",
    "id-inside-body": "blocking",
    "repeat-object-has-id": "blocking",
    "placed-by-container": "blocking",
    "no-params-sheet": "warning",
    "param-without-alias": "warning",
    "param-without-comment": "warning",
    "literal-dimension": "warning",
    "body-without-solid": "warning",
    "unit-system-not-mm": "warning",
    "not-at-z-zero": "warning",
}
SEVERITY_ORDER = {"blocking": 0, "warning": 1}

# A part problem (crafter_model.shape_problems) as a finding code.
PROBLEM_CODES = {
    "no-shape": "part-no-solid",
    "no-solid": "part-no-solid",
    "several-solids": "part-several-solids",
    "invalid-shape": "part-invalid-shape",
}

# Unit systems whose length unit is the millimetre, by the text FreeCAD 26.3 gives them.
MM_UNIT_SYSTEM_MARK = "(mm"

# Two values are the same dimension when they differ by less than this, in mm.
SAME_VALUE_MM = 1e-6
# Z = 0 is met when the lowest or highest point is within this of it, in mm (the fingerprint step).
Z_ZERO_MM = 1e-3

# Length properties checked for a number typed in, by object type. Other properties are not
# checked (README): their defaults would be reported as typed numbers.
PRIMITIVE_LENGTHS = {
    "Part::Box": ("Length", "Width", "Height"),
    "Part::Cylinder": ("Radius", "Height"),
    "Part::Cone": ("Radius1", "Radius2", "Height"),
    "Part::Sphere": ("Radius",),
    "Part::Torus": ("Radius1", "Radius2"),
    "Part::Prism": ("Circumradius", "Height"),
    "Part::Wedge": ("Xmin", "Xmax", "Ymin", "Ymax", "Zmin", "Zmax", "X2min", "X2max", "Z2min", "Z2max"),
}
# PartDesign features whose Length is used only when their Type is "Length".
LENGTH_TYPED_FEATURES = frozenset({"PartDesign::Pad", "PartDesign::Pocket"})
SKETCH_LENGTH_CONSTRAINTS = frozenset({"Distance", "DistanceX", "DistanceY", "Radius", "Diameter"})


def finding(code, **fields):
    """One finding: its code, the severity that code always has, and its own fields."""
    return {"code": code, "severity": SEVERITY[code], **fields}


def _container(obj):
    """The App::Part or PartDesign Body an object sits in, or None."""
    try:
        return obj.getParentGeoFeatureGroup()
    except Exception:  # objects without the GeoFeature interface
        return None


def body_of_feature(obj):
    """The body a PartDesign feature or sketch belongs to, or None for anything else."""
    if crafter_model.is_body(obj):
        return None
    container = _container(obj)
    return container if container is not None and crafter_model.is_body(container) else None


def moving_container(obj):
    """The container whose placement moves the object away from where its shape says, or None.

    FreeCAD stores a shape in its container's coordinates. An App::Part (or an assembly, which is
    one) with a placement of its own therefore moves the object without changing its shape, and
    Crafter, which reads the shape, would put the part in the wrong place.
    """
    container = _container(obj)
    if container is None or crafter_model.is_body(container):
        return None
    try:
        same = obj.getGlobalPlacement().isSame(obj.Placement, 1e-9)
    except Exception:  # an object without a placement
        return None
    return None if same else container


def part_findings(obj):
    """Findings about one part: its shape problems, and an ID put where it cannot work."""
    crafter_id = str(obj.CrafterId)
    shape = obj.Shape if crafter_model.is_shape_object(obj) else None
    out = []
    for code in sorted({PROBLEM_CODES[p] for p in crafter_model.shape_problems(shape)}):
        out.append(finding(code, crafterId=crafter_id, objectName=obj.Name))
    body = body_of_feature(obj)
    if body is not None:
        out.append(finding("id-inside-body", crafterId=crafter_id, objectName=obj.Name, bodyName=body.Name))
    if crafter_model.repeat_kind(obj) is not None:
        out.append(finding("repeat-object-has-id", crafterId=crafter_id, objectName=obj.Name))
    container = None if body is not None else moving_container(obj)
    if container is not None:
        out.append(finding("placed-by-container", crafterId=crafter_id, objectName=obj.Name, containerName=container.Name))
    return out


def unlinked_findings(obj):
    """Findings about one unlinked solid: only its position can be wrong."""
    container = moving_container(obj)
    if container is None:
        return []
    return [finding("placed-by-container", crafterId=None, objectName=obj.Name, containerName=container.Name)]


def unit_system_findings(doc):
    """A finding when the document shows lengths in a unit other than the millimetre."""
    unit_system = getattr(doc, "UnitSystem", None)
    if not isinstance(unit_system, str) or MM_UNIT_SYSTEM_MARK in unit_system:
        return []
    return [finding("unit-system-not-mm", unitSystem=unit_system)]


def _is_number(value):
    """True for a cell value that is a number or a quantity, not text."""
    if isinstance(value, bool):
        return False
    return isinstance(value, (int, float)) or hasattr(value, "Unit")


def params_findings(doc, params):
    """Findings about the Params sheet: missing, a number without an alias, an alias without a comment."""
    sheet = crafter_model.params_sheet(doc)
    if sheet is None:
        names = sorted(o.Name for o in doc.Objects if o.isDerivedFrom("Spreadsheet::Sheet"))
        return [finding("no-params-sheet", sheetNames=names)]
    out = []
    for address in sheet.getUsedCells():
        if sheet.getAlias(address):
            continue
        try:
            value = sheet.get(address)
        except Exception:  # a cell in error has no value
            continue
        if _is_number(value):
            out.append(finding("param-without-alias", cell=address))
    for p in params:
        if not (p["comment"] or "").strip():
            out.append(finding("param-without-comment", alias=p["alias"], cell=p["cell"]))
    return out


def _bound_paths(obj):
    """The property paths of an object that an expression drives, without a leading dot."""
    return {path.lstrip(".") for path, _ in obj.ExpressionEngine}


def _typed_lengths(obj):
    """(property path, value in mm) for each length of the object that no expression drives."""
    bound = _bound_paths(obj)
    out = []
    for prop in PRIMITIVE_LENGTHS.get(obj.TypeId, ()):
        if prop not in bound and prop in obj.PropertiesList:
            out.append((prop, float(getattr(obj, prop).Value)))
    if obj.TypeId in LENGTH_TYPED_FEATURES and getattr(obj, "Type", None) == "Length" and "Length" not in bound:
        out.append(("Length", float(obj.Length.Value)))
    if obj.isDerivedFrom("Sketcher::SketchObject"):
        for index, constraint in enumerate(obj.Constraints):
            if constraint.Type not in SKETCH_LENGTH_CONSTRAINTS or not constraint.Driving:
                continue
            named = f"Constraints.{constraint.Name}" if constraint.Name else None
            if named in bound or f"Constraints[{index}]" in bound:
                continue
            out.append((named or f"Constraints[{index}]", float(constraint.Value)))
    attached = getattr(obj, "MapMode", "Deactivated") != "Deactivated"
    if body_of_feature(obj) is None and not attached and "Placement" in obj.PropertiesList:
        if not ({"Placement", "Placement.Base"} & bound):
            base = obj.Placement.Base
            for axis, value in (("x", base.x), ("y", base.y), ("z", base.z)):
                if f"Placement.Base.{axis}" not in bound:
                    out.append((f"Placement.Base.{axis}", float(value)))
    return out


def literal_findings(doc, params):
    """A finding for each length typed into the geometry that equals a length parameter.

    Compared by absolute value, so a typed -30 mm matches a 30 mm parameter. Zero is never
    reported. A typed number that happens to equal a parameter it has nothing to do with is
    reported too; the severity is a warning for that reason. Links, arrays, clones, mirrors,
    compounds and binders are not checked.
    """
    lengths = [(p["alias"], abs(p["value"])) for p in params if p["unit"] == "mm" and p["value"] is not None]
    lengths = [(alias, value) for alias, value in lengths if value > SAME_VALUE_MM]
    if not lengths:
        return []
    out = []
    for obj in doc.Objects:
        # A repeat's placement is set by the tool that made it, and the repeat is reported anyway.
        if not crafter_model.is_shape_object(obj) or crafter_model.repeat_kind(obj) is not None:
            continue
        for path, value in _typed_lengths(obj):
            aliases = [alias for alias, p in lengths if abs(abs(value) - p) <= SAME_VALUE_MM]
            if aliases:
                out.append(finding("literal-dimension", objectName=obj.Name, property=path, valueMm=rounded(value), aliases=aliases))
    return out


def z_findings(boxes):
    """A finding when neither the lowest nor the highest point of the parts is at Z = 0.

    boxes: the axis-aligned boxes (minMm, maxMm) of the parts and unlinked solids whose position
    can be trusted. Nothing is reported for a model with no such solid.
    """
    if not boxes:
        return []
    low = min(b["minMm"][2] for b in boxes)
    high = max(b["maxMm"][2] for b in boxes)
    if abs(low) <= Z_ZERO_MM or abs(high) <= Z_ZERO_MM:
        return []
    return [finding("not-at-z-zero", minZMm=rounded(low), maxZMm=rounded(high))]


def _sort_key(f):
    """Blocking first, then by code, object, cell, property and alias, so two runs agree."""
    return (
        SEVERITY_ORDER[f["severity"]],
        f["code"],
        f.get("objectName") or "",
        crafter_model.split_cell(f["cell"]) if f.get("cell") else (0, 0),
        f.get("property") or "",
        f.get("alias") or "",
    )


def sorted_findings(findings):
    """The findings in their fixed output order."""
    return sorted(findings, key=_sort_key)
