# Reading a FreeCAD document for the import job: what is a part, what is a helper, what looks like
# an unlinked part, what each shape measures, the two fingerprints, and the Params sheet.
#
# Rules (guidelines 7.1, 7.4; roadmap V0 G2, G3):
#   - A part is any object with a CrafterId property. Never decided by name, label or visibility.
#   - A shape object is one derived from Part::Feature (primitives, booleans, PartDesign bodies and
#     features, sketches).
#   - An unlinked solid is a shape object with no CrafterId whose shape is exactly one valid solid
#     and which no other shape object consumes through a link property. Expressions do not count
#     as consuming (every object reads Params). Visibility is not used.
#   - A helper is any other shape object without a CrafterId.

import FreeCAD as App
import Part

import crafter_common
from crafter_common import rounded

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


def _linked_objects(value, found):
    """Collect every document object inside a link property's value (object, list, tuples)."""
    if isinstance(value, App.DocumentObject):
        found.append(value)
    elif isinstance(value, (list, tuple)):
        for item in value:
            _linked_objects(item, found)


def consumed_object_names(doc):
    """Names of objects that some shape object uses as an input through a link property.

    Link properties are those whose type starts with App::PropertyLink or App::PropertyXLink
    (Base and Tool of a boolean, Shapes of a fusion, Group of a PartDesign body, Profile of a pad).
    Groups and spreadsheets are not shape objects, so being in a group does not count.
    """
    names = set()
    for obj in doc.Objects:
        if not is_shape_object(obj):
            continue
        for prop in obj.PropertiesList:
            kind = obj.getTypeIdOfProperty(prop)
            if kind.startswith("App::PropertyLink") or kind.startswith("App::PropertyXLink"):
                found = []
                _linked_objects(getattr(obj, prop), found)
                names.update(o.Name for o in found if o.Name != obj.Name)
    return names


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
    """An import hint property as text, or None when the object does not carry it."""
    if not hasattr(obj, prop):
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


def _split_cell(address):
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


def parameters(doc):
    """Every aliased cell of the spreadsheet named Params: alias, cell, value, unit, comment.

    The comment is the text in column C of the same row (guidelines 7.1). Ordered by row, then
    column. An empty list when the document has no Params sheet.
    """
    sheet = doc.getObject("Params")
    if sheet is None or not sheet.isDerivedFrom("Spreadsheet::Sheet"):
        return []
    rows = []
    for address in sheet.getUsedCells():
        alias = sheet.getAlias(address)
        if not alias:
            continue
        row, col = _split_cell(address)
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
