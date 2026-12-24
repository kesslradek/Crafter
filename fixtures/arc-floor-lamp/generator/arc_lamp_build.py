"""Build the arc floor lamp test fixture headless.

Run:  CRAFTER_FIXTURE_OUT=<absolute folder> freecadcmd arc_lamp_build.py
Writes arc_floor_lamp_test.FCStd, arc_floor_lamp_test.expected.json and build.log into the folder.
build.log must end with "OK". Do not rename this file to a Python module name (spike S1).

A floor lamp from a reference photo the owner supplied: one bar of oak, constant section, bent to a
single circular arc, its foot housed in a square oak base block, a strip of light along the arc's
concave face. Seven parts:

  P-001 Base        oak block with an angled mortise for the bar's foot, a recess underneath for
                    the driver, a slot underneath for the mains lead and a wire bore
  P-002 Arc         the bar: one solid, foot cut level, top end cut square to the arc, a groove
                    along the concave face for the light, a wire bore up from the foot
  P-003 LedChannel  aluminium U-profile bent to the arc, filling the groove
  P-004 Diffuser    opal strip clipped in the profile's mouth, flush with the concave face
  P-005 LedStrip    flexible LED strip on the floor of the profile
  P-006 Driver      constant-voltage LED driver in the recess under the base, beside the wire bore
                    (bought)
  P-007 MainsLead   two-core flex from the driver out through the slot, along the floor

Part workbench only (as the hex pendant): every curved piece is a band between two cylinders
whose common axis is the arc's centre, parallel to Y, trimmed by boxes turned about Y. Each
cylinder and box reads Params through expressions; the arc's centre, radius and end angles are
derived parameters in the sheet. Millimetres, Z up, the underside of the base at Z = 0, the arc
in the XZ plane, the base centred on the origin. Looking along +Y the bar bulges to -X and its
lit face looks towards +X.

Angles in the sheet are measured at the arc's centre from the -X direction, positive upwards
(psi): a point of a circle of radius r is (centre_x - r cos psi, centre_z + r sin psi). A box
turned about -Y by gamma spans the directions phi = gamma .. gamma + 90 deg (phi from +X towards
+Z, phi = 180 deg - psi). Every rotation angle an expression sets stays inside 0 .. 180 deg about a
fixed axis, so FreeCAD has no reason to store the rotation with the axis reversed (what it does with
an angle outside that range was not tried). The build checks the wire bore's axis after each
recompute.
"""
import json
import math
import os
import sys
import traceback

sys.dont_write_bytecode = True  # nothing imported below may leave __pycache__ behind

import FreeCAD as App
import Part

OUT = os.environ.get("CRAFTER_FIXTURE_OUT", os.getcwd())
NAME = "arc_floor_lamp_test"
V = App.Vector
LOG = open(os.path.join(OUT, "build.log"), "w", encoding="utf-8")


def say(*parts):
    """Write one line to build.log (stdout is not reliable under freecadcmd, spike S1)."""
    LOG.write(" ".join(str(p) for p in parts) + "\n")
    LOG.flush()


# Name, value, what it sets. Values are estimates from the photo, not a design.
PARAMS = [
    ("lamp_height", "1500 mm", "Bar: height of the centre of its top end above the floor"),
    ("sagitta", "130 mm", "Arc: sagitta of the bar's centre line, measured from the chord between the base's top face and the top end"),
    ("lean", "2 deg", "Arc: tilt of that chord from vertical, top end towards the lit (concave) side"),
    ("bar_t", "50 mm", "Bar: section thickness in the plane of the arc, convex face to lit face"),
    ("bar_w", "30 mm", "Bar: section width across the arc (Y); also the width of the lit face"),
    ("groove_w", "16 mm", "Groove in the lit face: width; also the LED channel's outer width"),
    ("groove_d", "10 mm", "Groove in the lit face: depth; also the LED channel's outer depth"),
    ("light_inset", "30 mm", "Light: distance along the arc from the top end, and from the base's top face, to each end of the groove"),
    ("prof_wall", "1.2 mm", "LED channel: wall thickness"),
    ("diff_t", "1.5 mm", "Diffuser: thickness"),
    ("strip_w", "10 mm", "LED strip: width"),
    ("strip_t", "1.5 mm", "LED strip: thickness"),
    ("base_size", "220 mm", "Base: length and width, square"),
    ("base_t", "65 mm", "Base: thickness"),
    ("mortise_d", "30 mm", "Housed foot: depth of the mortise in the base, measured vertically"),
    ("bore_d", "8 mm", "Wire bore up through the base and the bar's foot into the groove: diameter"),
    ("driver_l", "120 mm", "Driver: length (along X)"),
    ("driver_w", "40 mm", "Driver: width"),
    ("driver_h", "20 mm", "Driver: height"),
    ("driver_clear", "3 mm", "Driver recess under the base: clearance round the driver and below it"),
    ("lead_d", "6 mm", "Mains lead: diameter"),
    ("lead_slot", "7 mm", "Slot under the base for the mains lead: width and height"),
    ("lead_len", "1500 mm", "Mains lead: length from the driver to the plug"),
    # derived
    ("chord", "=(lamp_height - base_t) / cos(lean)", "Derived: chord of the centre line from the base's top face to the top end"),
    ("half_ang", "=2 * atan(2 * sagitta / chord)", "Derived: half the angle the arc spans between the base's top face and the top end"),
    ("arc_r", "=chord / (2 * sin(half_ang))", "Derived: radius of the bar's centre line"),
    ("centre_x", "=(lamp_height - base_t) * tan(lean) / 2 + (arc_r - sagitta) * cos(lean)", "Derived: X of the arc's centre"),
    ("centre_z", "=(lamp_height + base_t) / 2 - (arc_r - sagitta) * sin(lean)", "Derived: Z of the arc's centre"),
    ("r_in", "=arc_r - bar_t / 2", "Derived: radius of the lit (concave) face"),
    ("r_floor", "=r_in + groove_d", "Derived: radius of the groove's floor"),
    ("foot_z", "=base_t - mortise_d", "Derived: height of the mortise floor, where the bar's foot is cut level"),
    ("ang_top", "=asin((lamp_height - centre_z) / arc_r)", "Derived: angle of the bar's top end at the arc's centre"),
    ("ang_base", "=asin((base_t - centre_z) / arc_r)", "Derived: angle where the centre line meets the base's top face"),
    ("ang_foot", "=asin((foot_z - centre_z) / arc_r)", "Derived: angle where the centre line meets the foot"),
    ("ang_light_top", "=ang_top - light_inset / arc_r * 180 deg / pi", "Derived: angle of the groove's upper end"),
    ("ang_light_foot", "=ang_base + light_inset / arc_r * 180 deg / pi", "Derived: angle of the groove's lower end"),
    ("bar_len", "=arc_r * (ang_top - ang_foot) * pi / 180 deg", "Derived: developed length of the bar along its centre line, foot to top end"),
    ("chan_len", "=(r_in + groove_d / 2) * (ang_light_top - ang_light_foot) * pi / 180 deg", "Derived: developed length of the LED channel, at the middle of its depth"),
    ("diff_len", "=(r_in + diff_t / 2) * (ang_light_top - ang_light_foot) * pi / 180 deg", "Derived: developed length of the diffuser, at the middle of its thickness"),
    ("led_len", "=(r_floor - prof_wall - strip_t / 2) * (ang_light_top - ang_light_foot) * pi / 180 deg", "Derived: LED strip length, at the middle of its thickness"),
    ("foot_x", "=centre_x - arc_r * cos(ang_foot)", "Derived: X of the centre of the bar's foot, where the wire bore starts"),
    ("groove_x", "=centre_x - r_floor * cos(ang_light_foot)", "Derived: X of the groove floor at its lower end, where the wire bore comes out"),
    ("groove_z", "=centre_z + r_floor * sin(ang_light_foot)", "Derived: Z of the groove floor at its lower end"),
    ("bore_tilt", "=atan2(groove_x - foot_x; groove_z - foot_z)", "Derived: tilt of the wire bore from vertical, positive towards +X"),
    ("bore_below", "=(foot_z - driver_h - driver_clear + 1 mm) / cos(bore_tilt)", "Derived: wire bore length below the foot, through the base into the driver recess"),
    ("bore_len", "=sqrt((groove_x - foot_x) ^ 2 + (groove_z - foot_z) ^ 2) + bore_below + bore_d", "Derived: wire bore length, recess to one diameter past the groove floor"),
    ("bore_mid_x", "=(foot_x + groove_x) / 2 + sin(bore_tilt) * (bore_d - bore_below) / 2", "Derived: X of the wire bore's midpoint"),
    ("bore_mid_z", "=(foot_z + groove_z) / 2 + cos(bore_tilt) * (bore_d - bore_below) / 2", "Derived: Z of the wire bore's midpoint"),
    ("bore_angle", "=mod(180 deg - bore_tilt; 180 deg)", "Derived: the wire bore cutter's turn about -Y, kept between 0 and 180 deg"),
    ("driver_y", "=bore_d / 2 + driver_clear + driver_w / 2", "Derived: Y of the driver's and the mains lead's centre line, beside the wire bore"),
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
        sheet.set(f"B{row}", value if value.startswith("=") else "=" + value)
        sheet.setAlias(f"B{row}", alias)
        sheet.set(f"C{row}", comment)
    sheet.setStyle("A1:C1", "bold")
    sheet.setColumnWidth("A", 120)
    sheet.setColumnWidth("C", 480)
    return sheet


def ex(obj, **expressions):
    """Bind properties to expressions; a double underscore stands for a dot (Placement__Base__x)."""
    for prop, expression in expressions.items():
        obj.setExpression(prop.replace("__", "."), expression)
    return obj


def band_cylinder(doc, name, label, radius, height):
    """A cylinder on the arc's axis (parallel to Y through the arc's centre), centred on Y = 0.

    Turned 90 deg about X, so its own Z runs along -Y and it spans Y = -height/2 .. height/2.
    """
    cyl = doc.addObject("Part::Cylinder", name)
    cyl.Label = label
    cyl.Placement = App.Placement(V(), App.Rotation(V(1, 0, 0), 90))
    return ex(cyl, Radius=radius, Height=height, Placement__Base__x="Params.centre_x",
              Placement__Base__y=f"({height}) / 2", Placement__Base__z="Params.centre_z")


def band(doc, name, label, inner, outer, height, inner_height=None):
    """The ring between two radii on the arc's axis: the section of a curved piece before trimming."""
    out_cyl = band_cylinder(doc, name + "Outer", label + " outer cylinder", outer, height)
    in_cyl = band_cylinder(doc, name + "Inner", label + " inner cylinder", inner, inner_height or f"{height} + 2 mm")
    ring = doc.addObject("Part::Cut", name + "Ring")
    ring.Label = label + " ring"
    ring.Base = out_cyl
    ring.Tool = in_cyl
    return ring


def wedge_box(doc, name, label, gamma):
    """A box with one corner on the arc's axis, turned about -Y by gamma: directions gamma .. gamma + 90 deg."""
    box = doc.addObject("Part::Box", name)
    box.Label = label
    box.Placement = App.Placement(V(), App.Rotation(V(0, -1, 0), 120))
    return ex(box, Length="2 * Params.arc_r", Width="2 * Params.bar_w", Height="2 * Params.arc_r",
              Placement__Base__x="Params.centre_x", Placement__Base__y="-Params.bar_w",
              Placement__Base__z="Params.centre_z", Placement__Rotation__Angle=gamma)


def common(doc, name, label, shapes):
    """What all the shapes have in common: a curved piece trimmed by its boxes."""
    obj = doc.addObject("Part::MultiCommon", name)
    obj.Label = label
    obj.Shapes = shapes
    return obj


def cut(doc, name, label, base, tool, refine=True):
    """Base minus tool."""
    obj = doc.addObject("Part::Cut", name)
    obj.Label = label
    obj.Base = base
    obj.Tool = tool
    obj.Refine = refine
    return obj


def box(doc, name, label, **expressions):
    """A Part box whose sizes and position are expressions."""
    obj = doc.addObject("Part::Box", name)
    obj.Label = label
    return ex(obj, **expressions)


PARTS = []


def part(obj, label, layer, material, kind, note):
    """Make obj a part: a readable label and the five Crafter properties, declared as hex_build.py does."""
    obj.Label = label
    crafter_id = f"P-{len(PARTS) + 1:03d}"
    for prop, value, doc in (
        ("CrafterId", crafter_id, "Permanent part ID. Never reuse or renumber."),
        ("CrafterLayer", layer, "Crafter layer"),
        ("CrafterMaterial", material, "Material"),
        ("CrafterKind", kind, "part or placeholder"),
        ("CrafterNote", note, "Note shown with the part"),
    ):
        obj.addProperty("App::PropertyString", prop, "Crafter", doc)
        setattr(obj, prop, value)
    PARTS.append(obj)
    return obj


def build():
    """Build the document; returns it."""
    doc = App.newDocument("ArcFloorLamp")
    doc.Label = "Arc floor lamp test"
    doc.Comment = ("Crafter test fixture: an oak bar bent to one circular arc, housed in a square oak base, "
                   "a strip of light along its concave face. All dimensions are in the Params sheet.")
    params_sheet(doc)
    doc.recompute()

    # ---- shared trimming boxes
    top_wedge = wedge_box(doc, "TopWedge", "Bar top end trim", "180 deg - Params.ang_top")
    light_top = wedge_box(doc, "LightTopWedge", "Light upper end trim", "180 deg - Params.ang_light_top")
    light_foot = wedge_box(doc, "LightFootWedge", "Light lower end trim", "90 deg - Params.ang_light_foot")
    above_foot = box(doc, "AboveFoot", "Bar foot trim (keeps what is above the mortise floor)",
                     Length="Params.arc_r + Params.bar_t", Width="2 * Params.bar_w",
                     Height="Params.lamp_height + Params.arc_r",
                     Placement__Base__x="Params.centre_x - Params.arc_r - Params.bar_t",
                     Placement__Base__y="-Params.bar_w", Placement__Base__z="Params.foot_z")
    mortise_slab = box(doc, "MortiseSlab", "Mortise depth slab",
                       Length="Params.arc_r + Params.bar_t", Width="2 * Params.bar_w",
                       Height="Params.mortise_d + 1 mm",
                       Placement__Base__x="Params.centre_x - Params.arc_r - Params.bar_t",
                       Placement__Base__y="-Params.bar_w", Placement__Base__z="Params.foot_z")
    # A straight bore from the driver recess through the base, in at the centre of the bar's foot and
    # out on the groove floor at its lower end. The cylinder is turned about -Y by bore_angle (0..180 deg)
    # and centred on the bore's midpoint, so it runs the right way whichever way the bore tilts.
    bore = doc.addObject("Part::Cylinder", "WireBore")
    bore.Label = "Wire bore cutter"
    bore.Placement = App.Placement(V(), App.Rotation(V(0, -1, 0), 10))
    ex(bore, Radius="Params.bore_d / 2", Height="Params.bore_len", Placement__Rotation__Angle="Params.bore_angle",
       Placement__Base__x="Params.bore_mid_x + Params.bore_len / 2 * sin(Params.bore_angle)",
       Placement__Base__z="Params.bore_mid_z - Params.bore_len / 2 * cos(Params.bore_angle)")

    # ---- the bar
    bar_ring = band(doc, "Bar", "Bar section", "Params.r_in", "Params.r_in + Params.bar_t", "Params.bar_w")
    bar_blank = common(doc, "BarBlank", "Bar blank, foot level, top end square", [bar_ring, top_wedge, above_foot])
    groove_ring = band(doc, "Groove", "Groove section", "Params.r_in - 1 mm", "Params.r_floor", "Params.groove_w")
    groove = common(doc, "GrooveCutter", "Groove cutter", [groove_ring, light_top, light_foot])
    bar_grooved = cut(doc, "BarGrooved", "Bar with groove", bar_blank, groove, refine=False)
    arc = cut(doc, "Arc", "Arc", bar_grooved, bore, refine=False)

    # ---- the base
    mortise = common(doc, "MortiseCutter", "Mortise cutter: the bar's foot", [bar_ring, top_wedge, mortise_slab])
    block = box(doc, "BaseBlock", "Base block blank", Length="Params.base_size", Width="Params.base_size",
                Height="Params.base_t", Placement__Base__x="-Params.base_size / 2",
                Placement__Base__y="-Params.base_size / 2")
    recess = box(doc, "DriverRecess", "Driver recess cutter",
                 Length="Params.driver_l + 2 * Params.driver_clear",
                 Width="Params.bore_d + Params.driver_w + 3 * Params.driver_clear",
                 Height="Params.driver_h + Params.driver_clear + 1 mm",
                 Placement__Base__x="-Params.driver_l / 2 - Params.driver_clear",
                 Placement__Base__y="-Params.bore_d / 2 - Params.driver_clear",
                 Placement__Base__z="-1 mm")
    slot = box(doc, "LeadSlot", "Mains lead slot cutter", Length="Params.base_size / 2 + 1 mm",
               Width="Params.lead_slot", Height="Params.lead_slot + 1 mm",
               Placement__Base__x="-Params.base_size / 2 - 1 mm", Placement__Base__y="Params.driver_y - Params.lead_slot / 2",
               Placement__Base__z="-1 mm")
    base_m = cut(doc, "BaseMortised", "Base with mortise", block, mortise, refine=False)
    base_r = cut(doc, "BaseRecessed", "Base with driver recess", base_m, recess)
    base_s = cut(doc, "BaseSlotted", "Base with lead slot", base_r, slot)
    base = cut(doc, "Base", "Base", base_s, bore, refine=False)

    # ---- light
    chan_band = band(doc, "Channel", "LED channel section", "Params.r_in", "Params.r_floor", "Params.groove_w")
    cavity = band_cylinder(doc, "ChannelCavity", "LED channel cavity cutter", "Params.r_floor - Params.prof_wall",
                           "Params.groove_w - 2 * Params.prof_wall")
    chan_u = cut(doc, "ChannelU", "LED channel U-section", chan_band, cavity, refine=False)
    channel = common(doc, "LedChannel", "LED channel", [chan_u, light_top, light_foot])
    diff_band = band(doc, "DiffuserBand", "Diffuser section", "Params.r_in", "Params.r_in + Params.diff_t",
                     "Params.groove_w - 2 * Params.prof_wall")
    diffuser = common(doc, "Diffuser", "Diffuser", [diff_band, light_top, light_foot])
    strip_band = band(doc, "StripBand", "LED strip section", "Params.r_floor - Params.prof_wall - Params.strip_t",
                      "Params.r_floor - Params.prof_wall", "Params.strip_w")
    strip = common(doc, "LedStrip", "LED strip", [strip_band, light_top, light_foot])

    # ---- driver and lead: the driver lies beside the wire bore, which comes down into the recess
    # next to its output end; the mains lead leaves its other end along the slot
    driver = box(doc, "Driver", "Driver", Length="Params.driver_l", Width="Params.driver_w", Height="Params.driver_h",
                 Placement__Base__x="-Params.driver_l / 2", Placement__Base__y="Params.driver_y - Params.driver_w / 2",
                 Placement__Base__z="Params.driver_clear")
    lead = doc.addObject("Part::Cylinder", "MainsLead")
    lead.Placement = App.Placement(V(), App.Rotation(V(0, -1, 0), 90))  # its own Z along -X
    ex(lead, Radius="Params.lead_d / 2", Height="Params.lead_len", Placement__Base__x="-Params.driver_l / 2",
       Placement__Base__y="Params.driver_y", Placement__Base__z="Params.lead_d / 2")

    part(base, "Base", "wood", "Oak, European", "made",
         "Oak block with an angled mortise for the bar's foot, cut from the same arc as the bar; underneath, a recess "
         "for the driver, a slot for the mains lead and the wire bore up into the mortise.")
    part(arc, "Arc", "wood", "Oak, European", "made",
         "One piece, glued up from thin oak laminations bent on a former to the arc's radius, then planed to section; "
         "or sawn from one wide board (the blank Crafter shows). Foot cut level and glued into the base's mortise; "
         "groove routed along the concave face; wire bore drilled up from the foot.")
    part(channel, "LED channel", "electrical", "Aluminium, anodised", "made",
         "U-profile cut to chan_len and bent to the arc, glued into the groove, open towards the lit face. "
         "Drill it for the strip's leads over the wire bore at its lower end.")
    part(diffuser, "Diffuser", "electrical", "Opal polycarbonate", "made",
         "Flexible opal strip cut to diff_len, clipped into the channel flush with the lit face.")
    part(strip, "LED strip", "electrical", "24 V LED strip, 2700 K", "made",
         "One length, led_len, stuck to the channel floor; its leads run down the wire bore to the driver.")
    part(driver, "Driver", "electrical", "24 V constant-voltage LED driver, 20 W", "bought",
         "Screwed to the ceiling of the recess under the base, beside the wire bore, output end towards it. "
         "Its size is a placeholder until the driver is chosen.")
    part(lead, "Mains lead", "electrical", "2-core flex, 0.75 mm2, with plug", "made",
         "Leaves the driver through the slot under the base and runs along the floor; fit a cord grip at the driver.")
    doc.recompute()
    return doc


def check(doc, tag):
    """Recompute; log the parts and the derived lengths; True when all is valid and nothing overlaps."""
    doc.recompute()
    sheet = doc.getObject("Params")
    broken = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    ok = not broken
    for obj in PARTS:
        shape = obj.Shape
        valid = shape.isValid() and len(shape.Solids) == 1 and shape.Volume > 0
        ok &= valid
        bb = shape.BoundBox
        say(tag, obj.CrafterId, obj.Name, "solids", len(shape.Solids), "valid", shape.isValid(),
            "volume", round(shape.Volume, 3),
            "box", [round(v, 3) for v in (bb.XMin, bb.YMin, bb.ZMin, bb.XMax, bb.YMax, bb.ZMax)])
    for i, a in enumerate(PARTS):
        for b in PARTS[i + 1:]:
            if not a.Shape.BoundBox.intersect(b.Shape.BoundBox):
                continue
            overlap = a.Shape.common(b.Shape).Volume
            if overlap > 1e-3:
                say(tag, "OVERLAP", a.Name, b.Name, round(overlap, 4))
                ok = False
    # the wire bore must open into the groove and stay inside the bar's foot
    # The wire bore: it must run from the foot's centre to the groove floor, open into the groove,
    # stay inside the bar between the two, and reach the driver recess.
    bore = doc.getObject("WireBore")
    bore_into_groove = bore.Shape.common(doc.getObject("GrooveCutter").Shape).Volume
    bore_into_recess = bore.Shape.common(doc.getObject("DriverRecess").Shape).Volume
    bore_on_driver = bore.Shape.common(doc.getObject("Driver").Shape).Volume  # the driver must not block it
    q = lambda alias: float(sheet.get(alias).Value)
    foot, groove_end = V(q("foot_x"), 0, q("foot_z")), V(q("groove_x"), 0, q("groove_z"))
    run = groove_end - foot
    axis = bore.Placement.Rotation.multVec(V(0, 0, 1))
    misalign = math.degrees(math.acos(min(1.0, abs(axis.dot(run) / run.Length))))
    start = foot + V(run).normalize() * q("bore_d")  # one diameter clear of both ends of the run
    in_foot = Part.makeCylinder(q("bore_d") / 2, run.Length - 2 * q("bore_d"), start, run)
    bore_in_wood = in_foot.common(doc.getObject("BarBlank").Shape).Volume / in_foot.Volume
    ok &= bore_into_groove > 1.0 and bore_into_recess > 1.0 and bore_on_driver < 1e-6 and bore_in_wood > 1 - 1e-9 and misalign < 1e-4
    say(tag, "wire bore: into groove mm3", round(bore_into_groove, 3), "into recess mm3", round(bore_into_recess, 3), "into driver mm3", round(bore_on_driver, 6),
        "inside the bar", round(bore_in_wood, 9), "off its line deg", round(misalign, 9))
    names = ("chord", "half_ang", "arc_r", "centre_x", "centre_z", "ang_top", "ang_base", "ang_foot",
             "ang_light_top", "ang_light_foot", "bar_len", "chan_len", "diff_len", "led_len", "bore_tilt", "bore_angle")
    say(tag, "derived", {n: str(sheet.get(n)) for n in names})
    rot = {n: (tuple(round(c, 6) for c in doc.getObject(n).Placement.Rotation.Axis),
               round(math.degrees(doc.getObject(n).Placement.Rotation.Angle), 6))
           for n in ("TopWedge", "LightTopWedge", "LightFootWedge", "WireBore")}
    say(tag, "wedge rotations", rot)
    top = max(o.Shape.BoundBox.ZMax for o in PARTS)
    low = min(o.Shape.BoundBox.ZMin for o in PARTS)
    say(tag, "lowest", round(low, 6), "highest", round(top, 3), "objects in error", broken, "->", "ok" if ok else "NOT OK")
    return ok and abs(low) < 1e-9


def hide_construction(doc):
    """FreeCAD's own Visibility flag: parts shown, helpers hidden (unverified in the interface)."""
    for obj in doc.Objects:
        if obj.TypeId == "Spreadsheet::Sheet":
            continue
        try:
            obj.Visibility = "CrafterId" in obj.PropertiesList
        except Exception as error:  # a property FreeCAD will not let a script change
            say("could not set visibility", obj.Name, error)


def bridge_size_module():
    """The bridge's finished-size module, to pin the curved parts' blanks; None if it is not found."""
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    folder = os.environ.get("CRAFTER_BRIDGE_FREECAD",
                            os.path.normpath(os.path.join(here, "..", "..", "..", "packages", "bridge", "freecad")))
    if not os.path.isfile(os.path.join(folder, "crafter_size.py")):
        return None
    sys.path.insert(0, folder)
    import crafter_size
    return crafter_size


def r6(v):
    """Rounded as the bridge writes geometry.json."""
    return round(float(v), 6)


def expected_result(doc):
    """The expected import result, measured on the finished document; boxes worked out where exact."""
    sheet = doc.getObject("Params")
    size_mod = bridge_size_module()
    q = lambda alias: float(sheet.get(alias).Value)
    exact = {
        "Base": {"finishedSizeMm": sorted([q("base_t"), q("base_size"), q("base_size")]),
                 "boxMinMm": [-q("base_size") / 2, -q("base_size") / 2, 0],
                 "boxMaxMm": [q("base_size") / 2, q("base_size") / 2, q("base_t")]},
        "Driver": {"finishedSizeMm": sorted([q("driver_h"), q("driver_w"), q("driver_l")]),
                   "boxMinMm": [-q("driver_l") / 2, q("driver_y") - q("driver_w") / 2, q("driver_clear")],
                   "boxMaxMm": [q("driver_l") / 2, q("driver_y") + q("driver_w") / 2, q("driver_clear") + q("driver_h")],
                   "volumeMm3": q("driver_l") * q("driver_w") * q("driver_h")},
        "MainsLead": {"finishedSizeMm": [q("lead_d"), q("lead_d"), q("lead_len")],
                      "boxMinMm": [-q("driver_l") / 2 - q("lead_len"), q("driver_y") - q("lead_d") / 2, 0],
                      "boxMaxMm": [-q("driver_l") / 2, q("driver_y") + q("lead_d") / 2, q("lead_d")],
                      "volumeMm3": math.pi * (q("lead_d") / 2) ** 2 * q("lead_len")},
    }
    parts = []
    for obj in PARTS:
        shape = obj.Shape
        bb = shape.optimalBoundingBox(False, False)
        entry = {"crafterId": obj.CrafterId, "objectName": obj.Name, "typeId": obj.TypeId}
        measured = {"boxMinMm": [bb.XMin, bb.YMin, bb.ZMin], "boxMaxMm": [bb.XMax, bb.YMax, bb.ZMax],
                    "volumeMm3": shape.Volume,
                    "finishedSizeMm": size_mod.finished_size(shape)["sizesMm"] if size_mod else "*"}
        worked = exact.get(obj.Name, {})
        for key in ("finishedSizeMm", "boxMinMm", "boxMaxMm", "volumeMm3"):
            value = worked.get(key, measured[key])
            if key in worked and measured[key] != "*":  # a worked-out value must agree with the measure
                a = value if isinstance(value, list) else [value]
                b = measured[key] if isinstance(measured[key], list) else [measured[key]]
                tol = 0.01 if key == "volumeMm3" else 0.001
                if any(abs(x - y) > tol / 10 for x, y in zip(a, b)):
                    raise RuntimeError(f"{obj.Name} {key}: worked out {a}, measured {b}")
            entry[key] = [r6(v) for v in value] if isinstance(value, list) else (value if value == "*" else r6(value))
        entry["problems"] = []
        parts.append(entry)
    helpers = [o for o in doc.Objects if o.isDerivedFrom("Part::Feature") and "CrafterId" not in o.PropertiesList]
    return {
        "fixture": NAME + ".FCStd",
        "note": ("Expected import result for the arc floor lamp, written by generator/arc_lamp_build.py from the finished "
                 "document. Worked out from the parameters: the Base's finished size and box, and everything of the "
                 "Driver and the MainsLead. Regression pins, measured with FreeCAD's API on the generated shapes "
                 "(Shape.Volume, Shape.optimalBoundingBox(False, False)): the Base's volume and every value of the Arc, "
                 "LedChannel, Diffuser and LedStrip; their finished sizes come from the bridge's own crafter_size.py "
                 "run on the same shapes. Lengths in mm within 0.001; volumes within 0.01 mm3."),
        "outcome": "ok",
        "parts": parts,
        "unlinkedSolids": [],
        "helperCount": len(helpers),
        "unsupportedObjects": [],
        "conventionFindings": [],
        "parameterAliases": [p[0] for p in PARAMS],
    }


try:
    say("freecad", ".".join(App.Version()[:3]))
    doc = build()
    sheet = doc.getObject("Params")
    ok = check(doc, "as designed")
    variations = [
        (("lamp_height", "1750 mm"), ("sagitta", "220 mm")),
        (("bar_t", "38 mm"), ("bar_w", "26 mm"), ("groove_w", "12 mm"), ("strip_w", "8 mm"), ("light_inset", "60 mm")),
        (("lean", "-4 deg"), ("sagitta", "80 mm"), ("base_size", "260 mm"), ("base_t", "55 mm"), ("mortise_d", "25 mm")),
        (("light_inset", "5 mm"), ("groove_d", "6 mm")),  # tilts the wire bore the other way
    ]
    design = {alias: value for alias, value, _ in PARAMS}
    for change in variations:
        for alias, value in change:
            sheet.set(sheet.getCellFromAlias(alias), "=" + value)
        ok &= check(doc, " ".join(f"{a}={v}" for a, v in change))
        for alias, _ in change:
            sheet.set(sheet.getCellFromAlias(alias), "=" + design[alias])
        ok &= check(doc, "back to design")
    hide_construction(doc)
    doc.recompute()
    stale = [o.Name for o in doc.Objects if any(s in o.State for s in ("Invalid", "Error", "Touched"))]
    say("stale before save", stale)
    ok &= not stale
    expected = expected_result(doc)
    say("helperCount", expected["helperCount"], "parts", len(PARTS))
    for p in expected["parts"]:
        say("expected", json.dumps(p))
    doc.saveAs(os.path.join(OUT, NAME + ".FCStd"))
    with open(os.path.join(OUT, NAME + ".expected.json"), "w", encoding="utf-8") as fh:
        json.dump(expected, fh, indent=1)
        fh.write("\n")
    say("OK" if ok else "FAIL")
except Exception:
    say(traceback.format_exc())
    say("FAIL")
LOG.close()
