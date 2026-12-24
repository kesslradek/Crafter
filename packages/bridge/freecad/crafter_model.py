# Reading a FreeCAD document for the import job: what is a part, what is a helper, what looks like
# an unlinked part, what Crafter cannot use as a part, what each shape measures, the two
# fingerprints, and the Params sheet.
#
# Rules (guidelines 7.1, 7.4; roadmap V0 G2, G3; roadmap V1 D2, V1.5):
#   - A part is any object that carries its own CrafterId property (in its PropertiesList). Never
#     decided by name, label or visibility. An App::Link answers hasattr(link, "CrafterId") with
#     its target's ID; that is the target's ID, not the link's, so hasattr is not used.
#   - A shape object is one derived from Part::Feature (primitives, booleans, PartDesign bodies and
#     features, sketches, Draft arrays and clones, mirrors, compounds).
#   - An object is consumed when another object builds from it through a link property: a
#     boolean's Base and Tool, a body's Group and Tip, a pad's Profile. Not consuming: references
#     (attachment, external geometry, axes and faces picked for direction or extent, binders),
#     hidden and internal link properties (a PartDesign feature's _Body points back at its own
#     body), groups and App::Part containers, and expressions (every object reads Params).
#   - A repeat (link, Draft array, Draft clone, Part mirror, Part compound) passes consumption
#     through: its source counts as consumed only when the repeat itself is consumed. So a part
#     that is linked, arrayed or mirrored stays a piece of its own, and a mirrored cutter used by a
#     boolean stays a helper.
#   - An unlinked solid is a shape object with no CrafterId, not a repeat, not consumed, whose
#     shape is exactly one valid solid. Visibility is not used.
#   - An unsupported object is one that looks like a piece but that Crafter cannot use as a part:
#     a repeat or a copy-by-reference that is not consumed and holds a solid, and an object that
#     is not consumed and holds several solids or an invalid one. It is reported by name with a
#     reason code (D2: silence is not allowed).
#   - A helper is any other shape object without a CrafterId (helperCount, unchanged meaning).

import FreeCAD as App
import Part

import crafter_common
from crafter_common import rounded

# Link properties that refer to another object without building from it.
REFERENCE_PROPERTIES = frozenset(
    {
        "AttachmentSupport",  # what a sketch, datum or primitive is attached to (1.0 and later)
        "Support",  # the same before 1.0; also what a ShapeBinder or SubShapeBinder copies
        "Context",  # SubShapeBinder: the container its copy is placed in
        "ExternalGeometry",  # edges a sketch projects from other objects
        "ReferenceAxis",  # revolution, groove, pad and pocket direction
        "UpToFace",
        "UpToFace2",
        "UpToShape",
        "UpToShape2",
        "StartReference",
        "MirrorPlane",
        "Direction",  # PartDesign patterns
        "Direction2",
        "Axis",  # PartDesign polar pattern
        "AxisLink",  # Part revolution
        "DirLink",  # Part extrusion
        "AxisReference",  # Draft arrays
        "LinkCopyOnChangeGroup",  # App::Link internals
        "LinkCopyOnChangeSource",
    }
)

# Object types that hold a copy of the object they link to, by kind (roadmap V1 D2).
LINK_TYPES = frozenset({"App::Link", "App::LinkElement", "App::LinkGroup"})
ARRAY_PROXIES = frozenset({"Array", "_Array", "PathArray", "_PathArray", "PathTwistedArray", "PointArray", "_PointArray"})
CLONE_PROXIES = frozenset({"Clone", "_Clone"})
BINDER_TYPES = frozenset({"PartDesign::ShapeBinder", "PartDesign::SubShapeBinder"})
# Repeats pass consumption through to their source; binders only refer to theirs.
PASS_THROUGH_KINDS = frozenset({"link", "array", "clone", "mirror", "compound"})
# Where each kind keeps what it repeats, for the report.
SOURCE_PROPERTIES = {
    "link": ("LinkedObject",),
    "array": ("Base",),
    "clone": ("Objects",),
    "mirror": ("Source",),
    "compound": ("Links",),
    "binder": ("Support",),
}

# Rounding applied to the quantities a fingerprint is built from. Spike-level evidence: shapes
# stored by FreeCAD 1.1.3 and the same shapes recomputed by 26.3 differ by at most 1.2e-9 mm in
# volume, area, centre and box, so these steps are about a million times the observed noise, and
# small enough that any real edit shows. Half-steps (0.0005 mm) are not values a person designs to.
LENGTH_STEP_DECIMALS = 3  # 0.001 mm
AREA_STEP_DECIMALS = 2  # 0.01 mm^2
VOLUME_STEP_DECIMALS = 2  # 0.01 mm^3
FINGERPRINT_VERSION = "v1"


def is_shape_object(obj):
    """True for objects that carry a Part shape: primitives, booleans, bodies, features, sketches."""
    return obj.isDerivedFrom("Part::Feature")


def is_part(obj):
    """True when the object carries its own CrafterId property (not one seen through a link)."""
    return "CrafterId" in obj.PropertiesList


def is_body(obj):
    """True for a PartDesign Body."""
    return obj.isDerivedFrom("PartDesign::Body")


def _proxy_class(obj):
    """Class name of a Python feature's proxy (Draft's Array, Clone), or None."""
    proxy = getattr(obj, "Proxy", None)
    return None if proxy is None else type(proxy).__name__


def repeat_kind(obj):
    """What kind of copy of another object this is: link, array, clone, mirror, compound, binder.

    None for anything else. Draft arrays and clones are recognised by their proxy class; an array
    whose proxy cannot be loaded is still recognised by its ArrayType and Base properties.
    """
    type_id = obj.TypeId
    if type_id in LINK_TYPES:
        return "link"
    if type_id == "Part::Mirroring":
        return "mirror"
    if type_id == "Part::Compound":
        return "compound"
    if type_id in BINDER_TYPES:
        return "binder"
    if type_id.endswith("FeaturePython"):
        proxy = _proxy_class(obj)
        props = obj.PropertiesList
        if proxy in ARRAY_PROXIES or ("ArrayType" in props and "Base" in props):
            return "array"
        if proxy in CLONE_PROXIES:
            return "clone"
    return None


def _is_link_property(kind):
    """True for property types that point at other objects."""
    return kind.startswith("App::PropertyLink") or kind.startswith("App::PropertyXLink")


def _is_reference_property(name, kind):
    """True for a link property that refers to an object without building from it."""
    return kind.endswith("Hidden") or name.startswith("_") or name in REFERENCE_PROPERTIES


def _linked_objects(value, found):
    """Collect every document object inside a link property's value (object, list, tuples)."""
    if isinstance(value, App.DocumentObject):
        found.append(value)
    elif isinstance(value, (list, tuple)):
        for item in value:
            _linked_objects(item, found)


def _property_targets(obj, prop):
    """The objects one link property of an object points at, without the object itself."""
    found = []
    try:
        _linked_objects(getattr(obj, prop), found)
    except Exception:  # a link to an object in a document that is not loaded
        return []
    return [o for o in found if o.Name != obj.Name]


def source_object_names(obj, kind):
    """Names of the objects a repeat or binder copies, sorted, for the report."""
    names = set()
    for prop in SOURCE_PROPERTIES.get(kind, ()):
        if prop in obj.PropertiesList:
            names.update(o.Name for o in _property_targets(obj, prop))
    return sorted(names)


def _consumers(doc):
    """For each object name, the names of the objects that build from it (see the rules above)."""
    consumers = {}
    for obj in doc.Objects:
        if not (is_shape_object(obj) or obj.TypeId in LINK_TYPES):
            continue
        for prop in obj.PropertiesList:
            kind = obj.getTypeIdOfProperty(prop)
            if not _is_link_property(kind) or _is_reference_property(prop, kind):
                continue
            for target in _property_targets(obj, prop):
                consumers.setdefault(target.Name, set()).add(obj.Name)
    return consumers


def consumed_object_names(doc):
    """Names of objects that another object builds from, directly or through consumed repeats.

    An object is consumed when a consumer that is not a repeat builds from it, or when a repeat
    that is itself consumed does. A repeat that nothing consumes leaves its source unconsumed: the
    source is still a piece, and the repeat is reported (unsupported_reason).
    """
    consumers = _consumers(doc)
    kinds = {o.Name: repeat_kind(o) for o in doc.Objects}
    memo = {}

    def consumed(name, path):
        if name in memo:
            return memo[name]
        result = False
        for consumer in sorted(consumers.get(name, ())):
            if kinds.get(consumer) not in PASS_THROUGH_KINDS:
                result = True
            elif consumer not in path:
                result = consumed(consumer, path | {consumer})
            if result:
                break
        memo[name] = result
        return result

    return {o.Name for o in doc.Objects if consumed(o.Name, frozenset({o.Name}))}


def _has_pattern(body):
    """True when a body holds a PartDesign pattern or mirror (a Transformed feature)."""
    return any(o.isDerivedFrom("PartDesign::Transformed") for o in body.Group)


def classify(doc):
    """Sort every object of a document into the lists the import reports.

    Returns a dict:
      parts        objects with their own CrafterId, in document order
      unlinked     shape objects that look like parts and have no CrafterId
      unsupported  (object, reason, source names, solid count) for objects that look like pieces
                   but cannot be parts; reasons link, array, clone, mirror, compound, binder,
                   pattern, several-solids, invalid-shape
      emptyBodies  bodies with no CrafterId that hold no solid yet
      helperCount  shape objects with no CrafterId that are not unlinked solids
    """
    consumed = consumed_object_names(doc)
    out = {"parts": [], "unlinked": [], "unsupported": [], "emptyBodies": [], "helperCount": 0}
    for obj in doc.Objects:
        if is_part(obj):
            out["parts"].append(obj)
            continue
        shape_object = is_shape_object(obj)
        kind = repeat_kind(obj)
        if not shape_object and kind is None:
            continue
        unlinked = False
        if obj.Name not in consumed and obj.TypeId != "App::LinkElement":
            shape = Part.getShape(obj) if kind == "link" else obj.Shape
            solids = 0 if shape.isNull() else len(shape.Solids)
            if kind is not None:
                if solids:
                    out["unsupported"].append((obj, kind, source_object_names(obj, kind), solids))
            elif solids > 1:
                reason = "pattern" if is_body(obj) and _has_pattern(obj) else "several-solids"
                out["unsupported"].append((obj, reason, [], solids))
            elif solids == 1 and not shape.isValid():
                out["unsupported"].append((obj, "invalid-shape", [], solids))
            elif solids == 1:
                out["unlinked"].append(obj)
                unlinked = True
            elif is_body(obj):
                out["emptyBodies"].append(obj)
        if shape_object and not unlinked:
            out["helperCount"] += 1
    return out


def shape_problems(shape):
    """Why a shape is not exactly one valid solid: a list of codes, empty when it is fine."""
    if shape is None or shape.isNull():
        return ["no-shape"]
    problems = []
    solids = len(shape.Solids)
    if solids == 0:
        problems.append("no-solid")
    elif solids > 1:
        problems.append("several-solids")
    if not shape.isValid():
        problems.append("invalid-shape")
    return problems


def centre_of_mass(shape):
    """Centre of mass of the shape's solids, weighted by volume, or None without solids."""
    solids = shape.Solids
    total = sum(s.Volume for s in solids)
    if not solids or abs(total) < 1e-12:
        return None
    c = App.Vector(0, 0, 0)
    for s in solids:
        c = c + s.CenterOfMass * (s.Volume / total)
    return c


def measures(shape, size_function=None):
    """Volume, area, counts, centre of mass and axis-aligned box of a shape, in mm.

    None when the shape has no solid, since none of these would mean anything. The box is OCCT's
    optimal box from the exact geometry, not the looser default box. size_function, when given,
    adds the finished size (spike S2).
    """
    if shape is None or shape.isNull() or not shape.Solids:
        return None
    box = shape.optimalBoundingBox(False, False)
    centre = centre_of_mass(shape)
    result = {
        "volumeMm3": shape.Volume,
        "areaMm2": shape.Area,
        "solidCount": len(shape.Solids),
        "faceCount": len(shape.Faces),
        "edgeCount": len(shape.Edges),
        "centreMm": [centre.x, centre.y, centre.z] if centre is not None else None,
        "axisAlignedBox": {
            "minMm": [box.XMin, box.YMin, box.ZMin],
            "maxMm": [box.XMax, box.YMax, box.ZMax],
            "sizeMm": [box.XLength, box.YLength, box.ZLength],
        },
    }
    if size_function is not None:
        result["finishedSize"] = size_function(shape)
    return result


def _fixed(value, decimals):
    """A number as fixed-point text, for fingerprint input. -0 prints as 0."""
    text = f"{round(value, decimals):.{decimals}f}"
    return text[1:] if text.startswith("-") and float(text) == 0 else text


def shape_fingerprint(m):
    """Fingerprint of the shape alone, the same for congruent parts wherever they sit (G2).

    Built from volume (0.01 mm^3), area (0.01 mm^2), face and edge counts, and, when present, the
    finished sizes sorted ascending (0.001 mm). A mirror image has the same fingerprint.
    """
    parts = [
        FINGERPRINT_VERSION,
        "vol=" + _fixed(m["volumeMm3"], VOLUME_STEP_DECIMALS),
        "area=" + _fixed(m["areaMm2"], AREA_STEP_DECIMALS),
        f"faces={m['faceCount']}",
        f"edges={m['edgeCount']}",
    ]
    size = m.get("finishedSize")
    if size is not None:
        parts.append("size=" + ",".join(_fixed(s, LENGTH_STEP_DECIMALS) for s in size["sizesMm"]))
    return FINGERPRINT_VERSION + ":" + crafter_common.short_hash("|".join(parts))


def placement_fingerprint(m):
    """Fingerprint of where the part is: changes when it moves or turns (G2).

    Built from the centre of mass and the axis-aligned box corners, each rounded to 0.001 mm. A
    turn that leaves both unchanged (a cylinder about its own axis, a symmetric part by 180
    degrees) leaves the part occupying the same space, and is not reported.
    """
    box = m["axisAlignedBox"]
    values = (m["centreMm"] or []) + box["minMm"] + box["maxMm"]
    text = "|".join([FINGERPRINT_VERSION] + [_fixed(v, LENGTH_STEP_DECIMALS) for v in values])
    return FINGERPRINT_VERSION + ":" + crafter_common.short_hash(text)


def output_measures(m):
    """The measures with every float rounded for the output file (crafter_common.rounded)."""
    if m is None:
        return None
    box = m["axisAlignedBox"]
    out = {
        "volumeMm3": rounded(m["volumeMm3"]),
        "areaMm2": rounded(m["areaMm2"]),
        "solidCount": m["solidCount"],
        "faceCount": m["faceCount"],
        "edgeCount": m["edgeCount"],
        "centreMm": [rounded(v) for v in m["centreMm"]] if m["centreMm"] is not None else None,
        "axisAlignedBox": {k: [rounded(v) for v in box[k]] for k in ("minMm", "maxMm", "sizeMm")},
    }
    if "finishedSize" in m:
        size = m["finishedSize"]
        out["finishedSize"] = (
            None
            if size is None
            else {
                "sizesMm": [rounded(v) for v in size["sizesMm"]],
                "axes": [[rounded(c, 9) for c in (a.x, a.y, a.z)] for a in size["axes"]],
                "method": size["method"],
            }
        )
    return out


def _hint(obj, prop):
    """An import hint property as text, or None when the object does not carry it itself."""
    if prop not in obj.PropertiesList:
        return None
    value = getattr(obj, prop)
    return value if isinstance(value, str) else str(value)


def hints(obj):
    """The import hints CrafterLayer, CrafterMaterial, CrafterKind and CrafterNote (guidelines 4)."""
    return {
        "layer": _hint(obj, "CrafterLayer"),
        "material": _hint(obj, "CrafterMaterial"),
        "kind": _hint(obj, "CrafterKind"),
        "note": _hint(obj, "CrafterNote"),
    }


# Units of FreeCAD's internal values, by quantity type. A parameter of any other type is reported
# with value None, because Crafter cannot use a number whose unit it does not know.
INTERNAL_UNITS = {
    "": None,
    "Length": "mm",
    "Area": "mm^2",
    "Volume": "mm^3",
    "Angle": "deg",
    "Mass": "kg",
    "TimeSpan": "s",
}


def _column_index(letters):
    """Spreadsheet column letters as a number: A=1, Z=26, AA=27."""
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch.upper()) - 64)
    return n


def split_cell(address):
    """A cell address such as B12 as (row 12, column 2)."""
    letters = "".join(ch for ch in address if ch.isalpha())
    digits = "".join(ch for ch in address if ch.isdigit())
    return int(digits), _column_index(letters)


def _parameter_value(raw):
    """A computed cell value as (number, unit). (None, None) for text or an unknown unit."""
    if isinstance(raw, bool):
        return None, None
    if isinstance(raw, (int, float)):
        return float(raw), None
    if isinstance(raw, App.Units.Quantity):
        unit_type = raw.Unit.Type
        if unit_type not in INTERNAL_UNITS:
            return None, unit_type
        return float(raw.Value), INTERNAL_UNITS[unit_type]
    return None, None


def params_sheet(doc):
    """The spreadsheet that holds the key dimensions, or None.

    The sheet whose object name is Params; failing that, the sheet whose label is Params. FreeCAD's
    interface names a new sheet Spreadsheet and lets the owner change only its label, and an
    expression such as Params.length finds a sheet by label too. Labels are unique in a document,
    so the second rule finds at most one sheet.
    """
    sheet = doc.getObject("Params")
    if sheet is not None and sheet.isDerivedFrom("Spreadsheet::Sheet"):
        return sheet
    for obj in doc.Objects:
        if obj.isDerivedFrom("Spreadsheet::Sheet") and obj.Label == "Params":
            return obj
    return None


def parameters(doc):
    """Every aliased cell of the Params sheet (params_sheet): alias, cell, value, unit, comment.

    The comment is the text in column C of the same row (guidelines 7.1). Ordered by row, then
    column. An empty list when the document has no Params sheet.
    """
    sheet = params_sheet(doc)
    if sheet is None:
        return []
    rows = []
    for address in sheet.getUsedCells():
        alias = sheet.getAlias(address)
        if not alias:
            continue
        row, col = split_cell(address)
        try:
            raw = sheet.get(alias)
        except Exception:  # a cell in error has no value
            raw = None
        value, unit = _parameter_value(raw)
        try:
            comment = sheet.get(f"C{row}")
        except Exception:  # empty cell
            comment = None
        if comment is not None and not isinstance(comment, str):
            comment = str(comment)
        rows.append(
            (row, col, {"alias": alias, "cell": address, "value": None if value is None else rounded(value, 9), "unit": unit, "comment": comment})
        )
    rows.sort(key=lambda r: (r[0], r[1]))
    return [r[2] for r in rows]
