"""Build the wave shelf test fixture headless: a slatted "parametric wave" wall shelf.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd wave_shelf_build.py
Writes wave_shelf_test.FCStd, wave_shelf_test.expected.json and build.log into the folder.
build.log must end with "OK". Do not rename this file to a Python module name (spike S1).

The shelf, from a reference photo the owner supplied (dimensions are estimates read off its
dimensioned elevation, 1600 mm long and 440 mm high):
  67 slats   flat profiles of 12 mm plywood standing perpendicular to the wall, at an even pitch.
             Their tops form two flat shelf surfaces, an upper one at Z = 0 and a lower one
             `drop` below it, joined by an S-shaped ramp. Their undersides hang down in a smooth
             wave; every slat projects the same distance, `shelf_depth`, from the wall.
  3 rails    beech battens screwed to the wall. Every slat has a notch at its back edge that
             hooks over the rail (or rails) it meets; the notch is cut by a copy of the rail
             blanks made from the same parameters, so slat and rail touch and never overlap.
  9 screws   fix the rails to the wall, each in a gap between two slats.

Orientation: millimetres, Z up, the wall is the plane Y = 0 and the shelf projects towards -Y,
X runs along the wall from the left end at X = 0. The upper shelf surface is the highest point,
at Z = 0, and everything hangs below it.

How a slat is built (Part workbench, three objects per slat):
  SlatNNProfile  a sketch in the slat's own plane, placed by its Placement at the slat's left
                 face and its top. It carries the slat's design values as properties in the
                 group "Slat": SlatNumber (typed, 1 to 67) and SlatX, SlatRamp, SlatRise,
                 SlatTop, SlatHeight, SlatDepth, each an expression on Params and SlatNumber.
                 Every slat's expressions are the same text; only SlatNumber differs.
                 The profile: a flat top (the shelf surface), a straight back edge against the
                 wall, a short vertical front edge (`slat_lip`), and a quarter ellipse from the
                 front edge down and back to the wall, drawn as ARC_STEPS straight segments.
                 Every vertex is pinned by DistanceX and DistanceY constraints to the sketch
                 origin, so the sketch cannot flip or self-intersect for any positive sizes.
  SlatNNBlank    Part::Extrusion of the profile by `slat_t`.
  SlatNN         Part::Cut of the blank by NotchCutter: the part, with the Crafter properties.
"""
import json
import math
import os
import sys
import time
import traceback

sys.dont_write_bytecode = True

import FreeCAD as App
import Part
import Sketcher

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
NAME = "wave_shelf_test"
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")

N_SLATS = 67  # fixed when the file is built: an object count cannot be an expression
ARC_STEPS = 12  # straight segments on the quarter ellipse of each slat's front and underside
SCREWS = {"Lower": 3, "Middle": 2, "Upper": 4}  # screws per rail, fixed when the file is built
# Smoothness limits, in pitches (smoothness() below). A step of 2.5 pitches between neighbouring
# bottoms is an underside sloping at 68 degrees. The design's steepest flank is the underside of the
# ramp, 47 mm at 24 mm pitch (2.0 pitches; the photo shows about 54 mm there); the abrupt second
# belly of the first version made a 156 mm step (6.5 pitches). A kink of 1.5 pitches is a change of
# slope of 36 mm per slat: the design's largest is 24 mm, the abrupt belly's was 168 mm.
STEP_LIMIT = 2.5
KINK_LIMIT = 1.5


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


PARAMS = [
    # overall
    ("length", "1600 mm", "Overall length along the wall, outer face of slat 1 to outer face of slat 67"),
    ("slat_t", "12 mm", "Slat thickness: the plywood sheet"),
    ("pitch", "=(length - slat_t) / 66", "Derived: slat spacing, face to face; 67 slats, a count fixed when the file was built"),
    ("gap", "=pitch - slat_t", "Derived: clear gap between two slats"),
    # levels and ramp
    ("drop", "295 mm", "Lower shelf surface below the upper shelf surface (the upper surface is Z = 0)"),
    ("ramp_start", "360 mm", "Ramp: distance from the left end where the slat tops start to rise from the lower level"),
    ("ramp_width", "300 mm", "Ramp: length along the wall over which the tops rise to the upper level"),
    ("ramp_skew", "2", "Ramp: shape exponent; 1 is a symmetric S, larger rises later and steeper"),
    # slat height: the wave in elevation
    ("slat_lip", "20 mm", "Slat front edge: straight vertical height below the shelf surface before the curve"),
    ("h_low", "60 mm", "Slat height, top to bottom at the wall, under the lower shelf away from the swells"),
    ("h_high", "85 mm", "Slat height, top to bottom at the wall, under the upper shelf away from the bellies"),
    ("slat_min_h", "60 mm", "Smallest slat height allowed anywhere; keeps room for a rail notch"),
    ("swell_depth", "120 mm", "Swell under the ramp: extra slat height at its centre"),
    ("swell_x", "590 mm", "Swell under the ramp: centre, from the left end"),
    ("swell_width", "290 mm", "Swell under the ramp: half-width, where the extra height falls to 37 %"),
    ("belly1_depth", "145 mm", "First belly under the upper shelf: extra slat height at its centre"),
    ("belly1_x", "840 mm", "First belly: centre, from the left end"),
    ("belly1_width", "110 mm", "First belly: half-width, where the extra height falls to 37 %"),
    ("belly2_depth", "160 mm", "Second belly: extra slat height at its peak"),
    ("belly2_x", "1140 mm", "Second belly: position of its peak, from the left end"),
    ("belly2_rise", "80 mm", "Second belly: half-width of its rise on the left, where the extra height falls to 37 %"),
    ("belly2_fade", "165 mm", "Second belly: length of its fade on the right, to 37 %"),
    ("belly2_shape", "1.6", "Second belly: fade exponent, above 1 so the peak stays smooth; larger holds its depth longer"),
    # plan: how far each slat projects from the wall
    ("shelf_depth", "200 mm", "Shelf depth: how far every slat projects from the wall, the same along the whole length"),
    # rails and fixings
    ("rail_t", "18 mm", "Rails: thickness from the wall, also the depth of each slat's notch"),
    ("rail_h", "30 mm", "Rails: height, also the height of each slat's notch"),
    ("rail_inset", "15 mm", "Upper and lower rails: rail top below the shelf surface it carries"),
    ("rail_mid_z", "-150 mm", "Middle rail: height of its top (Z), under the ramp and the first belly"),
    ("rail_low_from", "1", "Lower rail: first slat it carries (slat number)"),
    ("rail_low_to", "24", "Lower rail: last slat it carries (slat number)"),
    ("rail_mid_from", "25", "Middle rail: first slat it carries (slat number)"),
    ("rail_mid_to", "39", "Middle rail: last slat it carries (slat number)"),
    ("rail_up_from", "28", "Upper rail: first slat it carries (slat number)"),
    ("rail_up_to", "67", "Upper rail: last slat it carries (slat number)"),
    ("screw_d", "4.5 mm", "Wall screws: shank diameter"),
    ("screw_len", "50 mm", "Wall screws: length, head flush with the rail face"),
    ("screw_hole_d", "5 mm", "Rails: clearance hole for each wall screw"),
]

RAILS = [  # name, first/last slat aliases, Z of the rail top as an expression
    ("Lower", "rail_low_from", "rail_low_to", "-Params.drop - Params.rail_inset"),
    ("Middle", "rail_mid_from", "rail_mid_to", "Params.rail_mid_z"),
    ("Upper", "rail_up_from", "rail_up_to", "-Params.rail_inset"),
]

# The slat's design values, as properties of its profile sketch: (name, type, expression, tooltip).
# Unitless trigonometry in FreeCAD expressions is in degrees.
SLAT_PROPS = [
    ("SlatX", "App::PropertyLength", "Params.pitch * (SlatNumber - 1) + Params.slat_t / 2",
     "Centre of the slat along the wall, from the left end"),
    ("SlatRamp", "App::PropertyFloat",
     "max(0; min(1; (SlatX - Params.ramp_start) / Params.ramp_width)) ^ Params.ramp_skew",
     "Progress along the ramp, 0 before it, 1 after it"),
    ("SlatRise", "App::PropertyFloat", "SlatRamp ^ 2 * (3 - 2 * SlatRamp)",
     "Smooth step of the ramp: 0 on the lower level, 1 on the upper level"),
    ("SlatTop", "App::PropertyDistance", "-Params.drop * (1 - SlatRise)", "Height of the slat's top edge"),
    ("SlatHeight", "App::PropertyLength",
     "max(Params.slat_min_h; Params.h_low + (Params.h_high - Params.h_low) * SlatRise"
     " + Params.swell_depth * exp(-(((SlatX - Params.swell_x) / Params.swell_width) ^ 2))"
     " + Params.belly1_depth * exp(-(((SlatX - Params.belly1_x) / Params.belly1_width) ^ 2))"
     " + Params.belly2_depth * (SlatX < Params.belly2_x"
     " ? exp(-(((SlatX - Params.belly2_x) / Params.belly2_rise) ^ 2))"
     " : exp(-((abs(SlatX - Params.belly2_x) / Params.belly2_fade) ^ Params.belly2_shape))))",
     "Slat height at the wall, top edge to bottom"),
    ("SlatDepth", "App::PropertyLength", "Params.shelf_depth",
     "How far the slat projects from the wall"),
]


# ---------------------------------------------------------------- the same formulas in Python
def sheet_values(sheet):
    """Every parameter's current value in mm (or a plain number), read back from the sheet."""
    out = {}
    for alias, _, _ in PARAMS:
        v = sheet.get(alias)
        out[alias] = float(v.Value) if hasattr(v, "Value") else float(v)
    return out


def slat_design(p, number):
    """The slat's design values computed in Python from the parameters, mirroring SLAT_PROPS.

    Used for the sketch's starting geometry only; the model's values come from FreeCAD's
    expressions, and check() compares the two.
    """
    x = p["pitch"] * (number - 1) + p["slat_t"] / 2
    ramp = max(0.0, min(1.0, (x - p["ramp_start"]) / p["ramp_width"])) ** p["ramp_skew"]
    rise = ramp ** 2 * (3 - 2 * ramp)
    top = -p["drop"] * (1 - rise)
    belly2 = p["belly2_depth"] * (math.exp(-(((x - p["belly2_x"]) / p["belly2_rise"]) ** 2)) if x < p["belly2_x"]
                                  else math.exp(-((abs(x - p["belly2_x"]) / p["belly2_fade"]) ** p["belly2_shape"])))
    height = max(p["slat_min_h"], p["h_low"] + (p["h_high"] - p["h_low"]) * rise
                 + p["swell_depth"] * math.exp(-(((x - p["swell_x"]) / p["swell_width"]) ** 2))
                 + p["belly1_depth"] * math.exp(-(((x - p["belly1_x"]) / p["belly1_width"]) ** 2)) + belly2)
    depth = p["shelf_depth"]
    return dict(x=x, top=top, height=height, depth=depth)


def profile_points(depth, height, lip):
    """The profile's vertices in sketch coordinates (x out from the wall, y up from the top edge)."""
    pts = [(0.0, 0.0), (depth, 0.0)]
    for k in range(ARC_STEPS + 1):
        a = math.radians(90.0 * k / ARC_STEPS)
        pts.append((depth * math.cos(a), -(lip + (height - lip) * math.sin(a))))
    pts[-1] = (0.0, -height)
    return pts


def shoelace(pts):
    """Area of a simple polygon."""
    return abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))) / 2


# ---------------------------------------------------------------- the model
def params_sheet(doc):
    """The Params sheet: name in column A, value in B with an alias, comment in C (guidelines 7.1)."""
    sheet = doc.addObject("Spreadsheet::Sheet", "Params")
    sheet.Label = "Params"
    sheet.set("A1", "Name")
    sheet.set("B1", "Value")
    sheet.set("C1", "What it sets")
    for row, (alias, value, comment) in enumerate(PARAMS, 2):
        sheet.set(f"A{row}", alias)
        sheet.set(f"B{row}", value if value.startswith("=") else "=" + value)
        sheet.setAlias(f"B{row}", alias)
        sheet.set(f"C{row}", comment)
    sheet.setStyle("A1:C1", "bold")
    sheet.setColumnWidth("A", 120)
    sheet.setColumnWidth("C", 560)
    return sheet


def crafter(obj, number, label, layer, material, kind, note):
    """Give a part its label and the five Crafter properties, declared as hex_build.py declares them."""
    obj.Label = label
    for prop, value, tip in (
        ("CrafterId", f"P-{number:03d}", "Permanent part ID. Never reuse or renumber."),
        ("CrafterLayer", layer, "Crafter layer"),
        ("CrafterMaterial", material, "Material"),
        ("CrafterKind", kind, "part or placeholder"),
        ("CrafterNote", note, "Note shown with the part"),
    ):
        obj.addProperty("App::PropertyString", prop, "Crafter", tip)
        setattr(obj, prop, value)
    return obj


def rail_box(doc, name, label, rail):
    """A box the size and place of one rail's blank, from the rail's parameters."""
    _, first, last, top = rail
    box = doc.addObject("Part::Box", name)
    box.Label = label
    box.setExpression("Length", f"Params.pitch * (Params.{last} - Params.{first}) + Params.slat_t")
    box.setExpression("Width", "Params.rail_t")
    box.setExpression("Height", "Params.rail_h")
    box.setExpression(".Placement.Base.x", f"Params.pitch * (Params.{first} - 1)")
    box.setExpression(".Placement.Base.y", "-Params.rail_t")
    box.setExpression(".Placement.Base.z", f"{top} - Params.rail_h")
    return box


# Sketch plane: sketch x runs out from the wall (-Y), sketch y runs up (+Z); the normal is -X.
SLAT_PLANE = App.Rotation(App.Matrix(0, 0, -1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1))


def slat_profile(doc, number, start):
    """The profile sketch of slat `number`, with its design values as expression-driven properties."""
    sk = doc.addObject("Sketcher::SketchObject", f"Slat{number:02d}Profile")
    sk.Label = f"Slat {number} profile"
    sk.addProperty("App::PropertyInteger", "SlatNumber", "Slat", "Slat number, 1 at the left end. The only typed value")
    sk.SlatNumber = number
    for name, kind, expr, tip in SLAT_PROPS:
        sk.addProperty(kind, name, "Slat", tip)
        sk.setExpression(name, expr)
    sk.Placement = App.Placement(V(0, 0, 0), SLAT_PLANE)
    sk.setExpression(".Placement.Base.x", "Params.pitch * (SlatNumber - 1) + Params.slat_t")
    sk.setExpression(".Placement.Base.z", "SlatTop")

    pts = profile_points(start["depth"], start["height"], 20.0)
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        sk.addGeometry(Part.LineSegment(V(a[0], a[1], 0), V(b[0], b[1], 0)), False)
    for i in range(n):
        sk.addConstraint(Sketcher.Constraint("Coincident", i, 2, (i + 1) % n, 1))
    # vertex i is the start of line i
    sk.addConstraint(Sketcher.Constraint("Coincident", 0, 1, -1, 1))  # top back corner on the origin
    sk.addConstraint(Sketcher.Constraint("PointOnObject", 1, 1, -1))  # top front corner on the top line

    def pin(geo, axis, name, expr, value):
        c = sk.addConstraint(Sketcher.Constraint(axis, geo, 1, value))
        sk.renameConstraint(c, name)
        sk.setExpression(f".Constraints.{name}", expr)

    pin(1, "DistanceX", "depth", "SlatDepth", pts[1][0])
    for k in range(ARC_STEPS):
        angle = 90.0 * k / ARC_STEPS
        geo = k + 2
        pin(geo, "DistanceX", f"curve{k}_x", f"SlatDepth * cos({angle:g})", pts[geo][0])
        pin(geo, "DistanceY", f"curve{k}_y",
            f"-(Params.slat_lip + (SlatHeight - Params.slat_lip) * sin({angle:g}))", pts[geo][1])
    sk.addConstraint(Sketcher.Constraint("PointOnObject", n - 1, 1, -2))  # bottom back corner on the wall
    pin(n - 1, "DistanceY", "height", "-SlatHeight", pts[n - 1][1])
    return sk


def build():
    """Build the document. Returns it, the slats, the rails, the screws and the notch cutter."""
    doc = App.newDocument("WaveShelf")
    doc.Label = "Wave shelf test"
    doc.Comment = ("Crafter test fixture: a slatted wave wall shelf, 67 plywood slats on three wall rails. "
                   "All dimensions are in the Params sheet; dimensions estimated from a reference photo.")
    sheet = params_sheet(doc)
    doc.recompute()
    p = sheet_values(sheet)

    cutters = [rail_box(doc, f"NotchCutter{r[0]}", f"Notch cutter, {r[0].lower()} rail", r) for r in RAILS]
    cutter = doc.addObject("Part::MultiFuse", "NotchCutter")
    cutter.Label = "Notch cutter, all rails"
    cutter.Shapes = cutters

    ranges = {r[0]: (int(p[r[1]]), int(p[r[2]])) for r in RAILS}
    slats, rails, screws = [], [], []
    for number in range(1, N_SLATS + 1):
        profile = slat_profile(doc, number, slat_design(p, number))
        blank = doc.addObject("Part::Extrusion", f"Slat{number:02d}Blank")
        blank.Label = f"Slat {number} blank"
        blank.Base = profile
        blank.DirMode = "Normal"
        blank.Reversed = False
        blank.Solid = True
        blank.setExpression("LengthFwd", "Params.slat_t")
        slat = doc.addObject("Part::Cut", f"Slat{number:02d}")
        slat.Base = blank
        slat.Tool = cutter
        on = [name.lower() for name, (a, b) in ranges.items() if a <= number <= b]
        crafter(slat, number, f"Slat {number}", "wood", "Birch plywood, 12 mm", "made",
                f"CNC-cut from 12 mm plywood. Notched at the back for the {' and '.join(on)} rail"
                f"{'s' if len(on) > 1 else ''}; glue it onto the rail at the pitch, square to the wall.")
        slats.append(slat)

    pid = N_SLATS
    for rail in RAILS:
        name, first, last, top = rail
        blank = rail_box(doc, f"Rail{name}Blank", f"{name} rail blank", rail)
        holes = []
        for j in range(SCREWS[name]):
            # gap after slat g: g = first + 1 + round((last - first - 3) * j / (n - 1))
            gap = (f"(Params.{first} + 1 + round((Params.{last} - Params.{first} - 3) * {j} / {SCREWS[name] - 1}))")
            x = f"Params.pitch * {gap} - Params.gap / 2"
            z = f"{top} - Params.rail_h / 2"
            hole = doc.addObject("Part::Cylinder", f"Rail{name}Hole{j + 1}")
            hole.Label = f"{name} rail screw hole {j + 1}"
            hole.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(1, 0, 0), -90))
            hole.setExpression("Radius", "Params.screw_hole_d / 2")
            hole.setExpression("Height", "Params.rail_t + 2 mm")
            hole.setExpression(".Placement.Base.x", x)
            hole.setExpression(".Placement.Base.y", "-Params.rail_t - 1 mm")
            hole.setExpression(".Placement.Base.z", z)
            holes.append(hole)
            screw = doc.addObject("Part::Cylinder", f"Screw{name}{j + 1}")
            screw.Placement = App.Placement(V(0, 0, 0), App.Rotation(V(1, 0, 0), -90))
            screw.setExpression("Radius", "Params.screw_d / 2")
            screw.setExpression("Height", "Params.screw_len")
            screw.setExpression(".Placement.Base.x", x)
            screw.setExpression(".Placement.Base.y", "-Params.rail_t")
            screw.setExpression(".Placement.Base.z", z)
            screws.append((screw, name, j))
        fused = doc.addObject("Part::MultiFuse", f"Rail{name}Holes")
        fused.Label = f"{name} rail screw holes"
        fused.Shapes = holes
        cut = doc.addObject("Part::Cut", f"Rail{name}")
        cut.Base = blank
        cut.Tool = fused
        pid += 1
        a, b = ranges[name]
        crafter(cut, pid, f"{name} rail", "wood", "Beech, European", "made",
                f"Planed batten, carries slats {a} to {b}. Screwed to the wall through its {SCREWS[name]} holes, "
                f"level, before the slats are hung on it.")
        rails.append(cut)
    doc.recompute()
    for screw, name, j in screws:
        pid += 1
        gap_after = int(round(screw.Placement.Base.x / p["pitch"] + p["gap"] / 2 / p["pitch"]))
        crafter(screw, pid, f"Wall screw, {name.lower()} rail {j + 1}", "base",
                "Wood screw, countersunk, 4.5 x 50 mm, zinc-plated steel", "bought",
                f"In the gap between slats {gap_after} and {gap_after + 1}, into a wall plug to suit the wall; "
                f"head flush with the rail face.")
    return doc, sheet, slats, rails, [s for s, _, _ in screws], cutter


# ---------------------------------------------------------------- checks
def check(doc, sheet, slats, rails, screws, tag):
    """Recompute; True when every part is one valid solid, nothing overlaps, and every slat hangs right.

    "Hangs right": each slat is notched by exactly the rails whose slat range includes it, and each
    notch is the rail's full section (the rail neither shows above the slat's top nor below its
    bottom, and the slat is not split by it). Also checks the expressions against the Python mirror.
    """
    t0 = time.time()
    doc.recompute()
    recompute_s = time.time() - t0
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    p = sheet_values(sheet)
    parts = slats + rails + screws
    for o in parts:
        sh = o.Shape
        if not (sh.isValid() and len(sh.Solids) == 1 and sh.Volume > 0):
            say(tag, "BAD SHAPE", o.Name, "valid", sh.isValid(), "solids", len(sh.Solids))
            ok = False
    overlaps = []
    for i, a in enumerate(parts):
        for b in parts[i + 1:]:
            if a.Shape.BoundBox.intersect(b.Shape.BoundBox):
                v = a.Shape.common(b.Shape).Volume
                if v > 1e-3:
                    overlaps.append((a.Name, b.Name, round(v, 3)))
    if overlaps:
        ok = False
    ranges = {r[0]: (int(p[r[1]]), int(p[r[2]])) for r in RAILS}
    notch = p["slat_t"] * p["rail_t"] * p["rail_h"]
    worst_mirror = 0.0
    bad_hang = []
    for slat in slats:
        prof = slat.Base.Base
        n = prof.SlatNumber
        mirror = slat_design(p, n)
        worst_mirror = max(worst_mirror, abs(mirror["top"] - prof.SlatTop.Value),
                           abs(mirror["height"] - prof.SlatHeight.Value), abs(mirror["depth"] - prof.SlatDepth.Value))
        expected_rails = [name for name, (a, b) in ranges.items() if a <= n <= b]
        removed = slat.Base.Shape.Volume - slat.Shape.Volume
        if not expected_rails or abs(removed - notch * len(expected_rails)) > 1e-6:
            bad_hang.append((n, expected_rails, round(removed / notch, 4)))
        bb, bb0 = slat.Shape.BoundBox, slat.Base.Shape.BoundBox
        if abs(bb.ZMin - bb0.ZMin) > 1e-9 or abs(bb.ZMax - bb0.ZMax) > 1e-9:
            bad_hang.append((n, "notch changed the slat's height"))
    if bad_hang or worst_mirror > 1e-9 or p["gap"] <= 0:
        ok = False
    lo = min(o.Shape.BoundBox.ZMin for o in parts)
    hi = max(o.Shape.BoundBox.ZMax for o in parts)
    ok &= abs(hi) < 1e-9
    heights = [s.Base.Base.SlatHeight.Value for s in slats]
    depths = [s.Base.Base.SlatDepth.Value for s in slats]
    say(tag, "| recompute s", round(recompute_s, 2), "| objects in error", broken, "| overlaps", overlaps,
        "| slats not hung right", bad_hang, "| mirror diff", f"{worst_mirror:.1e}",
        "| Z", round(lo, 3), "to", round(hi, 6), "| pitch", round(p["pitch"], 4), "gap", round(p["gap"], 4),
        "| slat height", round(min(heights), 1), "to", round(max(heights), 1),
        "| depth", round(min(depths), 1), "to", round(max(depths), 1))
    ok &= smoothness(slats, p, tag)
    return ok


def smoothness(slats, p, tag):
    """True when the silhouette seen from the front reads as one flowing wave.

    Measured on the solids: each slat's bottom (lowest point, at the wall) and top. For every pair
    of neighbouring slats, the step in the bottom edge must not exceed STEP_LIMIT pitches, and for
    every three neighbours the change of step (a kink, a jump in slope) must not exceed KINK_LIMIT
    pitches; both hold along the whole length, the ramp included. The top edge must not step at
    all outside the ramp (pairs of slats that are both on one level). Logs the largest of each.
    """
    bottom = [s.Shape.BoundBox.ZMin for s in slats]
    top = [s.Shape.BoundBox.ZMax for s in slats]
    rise = [s.Base.Base.SlatRise for s in slats]
    pitch = p["pitch"]
    steps = sorted(((abs(bottom[i + 1] - bottom[i]), i + 1, i + 2) for i in range(len(slats) - 1)), reverse=True)
    kinks = sorted(((abs(bottom[i + 2] - 2 * bottom[i + 1] + bottom[i]), i + 2) for i in range(len(slats) - 2)),
                   reverse=True)
    tops = sorted(((abs(top[i + 1] - top[i]), i + 1, i + 2) for i in range(len(slats) - 1)), reverse=True)
    level_tops = [t for t in tops if rise[t[1] - 1] == rise[t[2] - 1] and rise[t[1] - 1] in (0.0, 1.0)]
    say(tag, "| bottom steps, largest (mm, slats)", [(round(v, 1), a, b) for v, a, b in steps[:4]],
        "limit", round(STEP_LIMIT * pitch, 1),
        "| kinks (mm, slat)", [(round(v, 1), n) for v, n in kinks[:3]], "limit", round(KINK_LIMIT * pitch, 1),
        "| top steps (ramp)", [(round(v, 1), a, b) for v, a, b in tops[:2]],
        "| top steps outside the ramp, largest", round(max([v for v, _, _ in level_tops] + [0.0]), 9))
    return (steps[0][0] <= STEP_LIMIT * pitch and kinks[0][0] <= KINK_LIMIT * pitch
            and all(v < 1e-9 for v, _, _ in level_tops) and p["belly2_shape"] > 1)


def set_param(sheet, alias, value):
    """Set one parameter's value."""
    sheet.set(sheet.getCellFromAlias(alias), "=" + value)


def hide_construction(doc, parts):
    """Set FreeCAD's own Visibility flag: parts shown, every helper hidden (unverified in the interface)."""
    ids = {o.Name for o in parts}
    for obj in doc.Objects:
        if obj.TypeId == "Spreadsheet::Sheet":
            continue
        try:
            obj.Visibility = obj.Name in ids
        except Exception as error:  # a property FreeCAD will not let a script change
            say("could not set visibility", obj.Name, error)


# ---------------------------------------------------------------- the expected import result
def r6(v):
    """Round to the 6 decimals the import writes."""
    return round(v + 0.0, 6)


def expected(doc, sheet, slats, rails, screws):
    """The expected-result file, worked out from the parameters as FreeCAD evaluated them.

    Slats: finished size thickness x depth x height and the box from the profile's properties; the
    volume from the profile's vertices (shoelace) times the thickness, less one rail section per
    notch. Rails: box less the screw holes. Screws: cylinders. The generator also checks each
    worked-out volume against FreeCAD's Shape.Volume.
    """
    p = sheet_values(sheet)
    ranges = {r[0]: (int(p[r[1]]), int(p[r[2]])) for r in RAILS}
    notch = p["slat_t"] * p["rail_t"] * p["rail_h"]
    rows, worst = [], 0.0
    for slat in slats:
        prof = slat.Base.Base
        n, depth, height, top = prof.SlatNumber, prof.SlatDepth.Value, prof.SlatHeight.Value, prof.SlatTop.Value
        x0 = p["pitch"] * (n - 1)
        notches = sum(1 for a, b in ranges.values() if a <= n <= b)
        volume = shoelace(profile_points(depth, height, p["slat_lip"])) * p["slat_t"] - notches * notch
        worst = max(worst, abs(volume - slat.Shape.Volume))
        rows.append((slat, sorted([p["slat_t"], depth, height]), [x0, -depth, top - height],
                     [x0 + p["slat_t"], 0.0, top], volume))
    rail_tops = {"Lower": -p["drop"] - p["rail_inset"], "Middle": p["rail_mid_z"], "Upper": -p["rail_inset"]}
    for rail, (name, _, _, _) in zip(rails, RAILS):
        a, b = ranges[name]
        length = p["pitch"] * (b - a) + p["slat_t"]
        x0 = p["pitch"] * (a - 1)
        volume = length * p["rail_t"] * p["rail_h"] - SCREWS[name] * math.pi * (p["screw_hole_d"] / 2) ** 2 * p["rail_t"]
        worst = max(worst, abs(volume - rail.Shape.Volume))
        rows.append((rail, sorted([p["rail_t"], p["rail_h"], length]),
                     [x0, -p["rail_t"], rail_tops[name] - p["rail_h"]], [x0 + length, 0.0, rail_tops[name]], volume))
    for screw in screws:
        r, base = p["screw_d"] / 2, screw.Placement.Base
        volume = math.pi * r * r * p["screw_len"]
        worst = max(worst, abs(volume - screw.Shape.Volume))
        rows.append((screw, [p["screw_d"], p["screw_d"], p["screw_len"]],
                     [base.x - r, -p["rail_t"], base.z - r], [base.x + r, p["screw_len"] - p["rail_t"], base.z + r],
                     volume))
    for obj, _, lo, hi, _ in rows:  # the worked-out box against FreeCAD's own
        bb = obj.Shape.optimalBoundingBox(False, False)
        worst = max(worst, max(abs(u - v) for u, v in zip(lo + hi, [bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax])))
    helpers = [o for o in doc.Objects if o.isDerivedFrom("Part::Feature") and "CrafterId" not in o.PropertiesList]
    result = {
        "fixture": f"{NAME}.FCStd",
        "note": ("Expected import result, written by generator/wave_shelf_build.py from the parameters as FreeCAD "
                 "evaluated them, not copied from an import run. Slats: finished size slat_t x SlatDepth x "
                 "SlatHeight and the box from each profile's properties; volume from the profile's vertices "
                 "(shoelace) times slat_t, less one rail section per notch. Rails: box less the screw holes. "
                 "Screws: cylinders. Each worked-out value agrees with FreeCAD's Shape.Volume and "
                 "optimalBoundingBox to within 1e-6. Lengths in mm within 0.001; volumes within 0.01 mm3."),
        "outcome": "ok",
        "parts": [{
            "crafterId": obj.CrafterId, "objectName": obj.Name, "typeId": obj.TypeId,
            "finishedSizeMm": [r6(v) for v in size], "boxMinMm": [r6(v) for v in lo],
            "boxMaxMm": [r6(v) for v in hi], "volumeMm3": r6(volume), "problems": [],
        } for obj, size, lo, hi, volume in rows],
        "unlinkedSolids": [],
        "helperCount": len(helpers),
        "unsupportedObjects": [],
        "conventionFindings": [],
        "parameterAliases": [alias for alias, _, _ in PARAMS],
    }
    return result, worst


# ---------------------------------------------------------------- main
try:
    started = time.time()
    say("freecad", ".".join(App.Version()[:3]))
    doc, sheet, slats, rails, screws, cutter = build()
    say("built in s", round(time.time() - started, 2), "| objects", len(doc.Objects), "| parts",
        len(slats) + len(rails) + len(screws), "| expressions", sum(len(o.ExpressionEngine) for o in doc.Objects))
    ok = check(doc, sheet, slats, rails, screws, "as designed")
    designed = {alias: value for alias, value, _ in PARAMS}
    changes = [("shelf_depth", "260 mm"), ("belly1_depth", "220 mm"), ("drop", "250 mm"), ("slat_t", "18 mm")]
    for alias, value in changes + [(alias, designed[alias]) for alias, _ in changes]:
        set_param(sheet, alias, value)
        ok &= check(doc, sheet, slats, rails, screws, f"{alias} {value}")
    doc.recompute()
    for slat in slats:
        prof = slat.Base.Base
        say("slat", prof.SlatNumber, "top", round(prof.SlatTop.Value, 3), "height", round(prof.SlatHeight.Value, 3),
            "depth", round(prof.SlatDepth.Value, 3), "faces", len(slat.Shape.Faces), "volume", round(slat.Shape.Volume, 3))
    hide_construction(doc, slats + rails + screws)
    result, worst = expected(doc, sheet, slats, rails, screws)
    say("expected file: worst difference between worked-out and FreeCAD values", f"{worst:.2e}",
        "| helperCount", result["helperCount"])
    ok &= worst < 1e-6
    stale = [o.Name for o in doc.Objects if "Touched" in o.State or "Invalid" in o.State]
    ok &= not stale
    doc.saveAs(os.path.join(OUT, f"{NAME}.FCStd"))
    with open(os.path.join(OUT, f"{NAME}.expected.json"), "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1)
        f.write("\n")
    say("total s", round(time.time() - started, 2), "| stale", stale)
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
