#!/usr/bin/env python3
"""Spike S7: draw one A4 landscape part sheet (SVG) from what s7_extract.FCMacro found.

Any Python 3, standard library only. Run:  s7_sheet.py EXTRACT.json OUT.svg

Everything on the sheet comes from the extract file, which comes from the model's geometry: the
views (hidden lines from FreeCAD's TechDraw.projectEx), the reference faces chosen by rule, and the
cuts and holes that turn the blank into the part. Numbers are written with one decimal, millimetres
stated once. The cut and hole tables are written so that s7_rebuild.FCMacro can read them back from
the SVG text and rebuild the part from the sheet alone.
"""
import html
import json
import math
import sys

D = json.load(open(sys.argv[1]))
OUT = sys.argv[2]
L, W, T = D["blank"]
FSU = D["references"]["faceSideUp"]
BLANK_END = D["references"]["blankEndDatum"]
FONT = "Helvetica, Arial, sans-serif"
TXT = 2.5  # dimension text height, mm (ISO 129 minimum for A4)
SMALL = 2.2
SCALES = [(1, "1:1"), (0.5, "1:2"), (0.2, "1:5"), (0.1, "1:10")]


def f1(v):
    s = "%.1f" % v
    return "0.0" if s == "-0.0" else s


def zr_of(z):
    """Sheet z (from the face side) to the drawing's up coordinate."""
    return T - z if FSU else z


def zs_of(zr):
    return T - zr if FSU else zr


# ------------------------------------------------------------------ SVG helpers
EL = []


def esc(s):
    return html.escape(str(s), quote=True)


def line(x1, y1, x2, y2, w=0.18, dash=None, cls=None):
    d = ' stroke-dasharray="%s"' % dash if dash else ""
    c = ' class="%s"' % cls if cls else ""
    EL.append('<line x1="%.3f" y1="%.3f" x2="%.3f" y2="%.3f" stroke-width="%.2f"%s%s/>' % (x1, y1, x2, y2, w, d, c))


def poly(pts, w=0.18, dash=None, closed=False):
    if len(pts) < 2:
        return
    d = "M" + " L".join("%.3f %.3f" % p for p in pts) + (" Z" if closed else "")
    da = ' stroke-dasharray="%s"' % dash if dash else ""
    EL.append('<path d="%s" stroke-width="%.2f"%s/>' % (d, w, da))


def text(x, y, s, size=TXT, anchor="start", rot=0, weight=None, cls=None, raw=False):
    t = ' transform="rotate(%g %.3f %.3f)"' % (rot, x, y) if rot else ""
    wgt = ' font-weight="%s"' % weight if weight else ""
    c = ' class="%s"' % cls if cls else ""
    body = s if raw else esc(s)
    EL.append('<text x="%.3f" y="%.3f" font-size="%.2f" text-anchor="%s"%s%s%s>%s</text>'
              % (x, y, size, anchor, t, wgt, c, body))


def circle(cx, cy, r, w=0.18, dash=None):
    d = ' stroke-dasharray="%s"' % dash if dash else ""
    EL.append('<circle cx="%.3f" cy="%.3f" r="%.3f" stroke-width="%.2f"%s/>' % (cx, cy, r, w, d))


VIS, HID, THIN = 0.35, 0.25, 0.18
HID_DASH = "1.5 0.8"
PHANTOM = "4 0.6 0.6 0.6 0.6 0.6"
CHAIN = "5 0.8 0.8 0.8"


def spread(desired, gap, lo=-1e9, hi=1e9):
    """1-D label placement: keep labels at least `gap` apart, each cluster centred on its targets."""
    order = sorted(range(len(desired)), key=lambda i: desired[i])
    clusters = [[i] for i in order]
    pos = {i: desired[i] for i in order}
    changed = True
    while changed:
        changed = False
        for c in clusters:
            n = len(c)
            centre = sum(desired[i] for i in c) / n
            start = centre - gap * (n - 1) / 2
            start = max(lo, min(start, hi - gap * (n - 1)))
            for k, i in enumerate(c):
                pos[i] = start + k * gap
        merged = [clusters[0]]
        for c in clusters[1:]:
            if pos[c[0]] - pos[merged[-1][-1]] < gap - 1e-9:
                merged[-1] = merged[-1] + c
                changed = True
            else:
                merged.append(c)
        clusters = merged
    return [pos[i] for i in range(len(desired))]


# ------------------------------------------------------------------ views
class View:
    """A projection placed on the paper: paper = (ox + u*s, oy - v*s)."""

    def __init__(self, key, s, ox, oy, urange=None, flip_v=False):
        self.d = D["views"][key]
        self.key, self.s, self.ox, self.oy, self.urange = key, s, ox, oy, urange

    def p(self, u, v):
        return (self.ox + u * self.s, self.oy - v * self.s)

    def clip(self, pts):
        """Clip a polyline to the u-range of a detail view; returns a list of polylines."""
        if not self.urange:
            return [pts]
        a, b = self.urange
        out, cur = [], []
        for (u0, v0), (u1, v1) in zip(pts[:-1], pts[1:]):
            t0, t1 = 0.0, 1.0
            du = u1 - u0
            if abs(du) < 1e-12:
                if u0 < a or u0 > b:
                    if cur:
                        out.append(cur)
                        cur = []
                    continue
            else:
                ta, tb = (a - u0) / du, (b - u0) / du
                t0, t1 = max(0.0, min(ta, tb)), min(1.0, max(ta, tb))
                if t0 > t1:
                    if cur:
                        out.append(cur)
                        cur = []
                    continue
            p0 = (u0 + du * t0, v0 + (v1 - v0) * t0)
            p1 = (u0 + du * t1, v0 + (v1 - v0) * t1)
            if not cur or abs(cur[-1][0] - p0[0]) > 1e-9 or abs(cur[-1][1] - p0[1]) > 1e-9:
                if cur:
                    out.append(cur)
                cur = [p0]
            cur.append(p1)
            if t1 < 1.0:
                out.append(cur)
                cur = []
        if cur:
            out.append(cur)
        return out

    def draw(self, hidden=True):
        vis, hid = clean_lines(self.d)
        for pl in hid if hidden else ():
            for c in self.clip(pl):
                poly([self.p(*q) for q in c], HID, HID_DASH)
        for pl in vis:
            for c in self.clip(pl):
                poly([self.p(*q) for q in c], VIS)


def clean_lines(d):
    """Merge coincident edges (several layers project onto the same line) and drop hidden lines that
    lie under visible ones. Without this, overlapping dashed copies with different dash phases print
    as a solid line and a hidden edge reads as a visible one."""
    def key_of(p0, p1):
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        n = math.hypot(dx, dy)
        if n < 1e-9:
            return None
        dx, dy = dx / n, dy / n
        if dx < -1e-9 or (abs(dx) < 1e-9 and dy < 0):
            dx, dy = -dx, -dy
        off = -dy * p0[0] + dx * p0[1]
        return (round(dx, 5), round(dy, 5), round(off, 3)), (dx, dy)

    def groups(names):
        g, curves = {}, []
        for name in names:
            for pl in d.get(name, []):
                if len(pl) == 2:
                    k = key_of(pl[0], pl[1])
                    if k is None:
                        continue
                    (kk, (dx, dy)) = k
                    t0 = pl[0][0] * dx + pl[0][1] * dy
                    t1 = pl[1][0] * dx + pl[1][1] * dy
                    g.setdefault(kk, (dx, dy, pl[0], []))[3].append(tuple(sorted((t0, t1))))
                else:
                    curves.append(pl)
        return g, curves

    def union(iv):
        out = []
        for a, b in sorted(iv):
            if out and a <= out[-1][1] + 1e-6:
                out[-1][1] = max(out[-1][1], b)
            else:
                out.append([a, b])
        return out

    def minus(iv, cut):
        res = []
        for a, b in iv:
            pieces = [[a, b]]
            for c0, c1 in cut:
                nxt = []
                for p0, p1 in pieces:
                    if c1 <= p0 + 1e-6 or c0 >= p1 - 1e-6:
                        nxt.append([p0, p1])
                        continue
                    if c0 > p0 + 1e-6:
                        nxt.append([p0, c0])
                    if c1 < p1 - 1e-6:
                        nxt.append([c1, p1])
                pieces = nxt
            res += pieces
        return [p for p in res if p[1] - p[0] > 0.05]

    def back(kk, dx, dy, ref, a, b):
        # the line's foot point: ref projected onto the line, then along it
        t_ref = ref[0] * dx + ref[1] * dy
        bx, by = ref[0] - dx * t_ref, ref[1] - dy * t_ref
        return [[bx + dx * a, by + dy * a], [bx + dx * b, by + dy * b]]

    vg, vc = groups(("visHard", "visOutline"))
    hg, hc = groups(("hidHard", "hidOutline"))
    vis, hid = [], []
    for kk, (dx, dy, ref, iv) in vg.items():
        for a, b in union(iv):
            vis.append(back(kk, dx, dy, ref, a, b))
    for kk, (dx, dy, ref, iv) in hg.items():
        cut = union(vg[kk][3]) if kk in vg else []
        for a, b in minus(union(iv), cut):
            hid.append(back(kk, dx, dy, ref, a, b))
    seen = set()
    for pl in vc:
        k = tuple((round(p[0], 2), round(p[1], 2)) for p in pl)
        if k not in seen and tuple(reversed(k)) not in seen:
            seen.add(k)
            vis.append(pl)
    for pl in hc:
        k = tuple((round(p[0], 2), round(p[1], 2)) for p in pl)
        if k not in seen and tuple(reversed(k)) not in seen:
            seen.add(k)
            hid.append(pl)
    return vis, hid


def choose_scale(length, room):
    for s, name in SCALES:
        if length * s <= room:
            return s, name
    return SCALES[-1]


# Every point the sheet must locate, in the plan (x, y): cut polygon vertices and hole centres.
def cut_points(c):
    pts = []
    for e in c["loops"][0]:
        if e["type"] == "line":
            pts.append(tuple(e["a"]))
    return pts


def is_corner(x, y):
    return (abs(x) < 1e-4 or abs(x - L) < 1e-4) and (abs(y) < 1e-4 or abs(y - W) < 1e-4)


def is_rect(pts):
    xs = sorted({round(p[0], 4) for p in pts})
    ys = sorted({round(p[1], 4) for p in pts})
    return len(pts) == 4 and len(xs) == 2 and len(ys) == 2


def poly_centroid(pts):
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        k = x0 * y1 - x1 * y0
        a += k
        cx += (x0 + x1) * k
        cy += (y0 + y1) * k
    a /= 2
    if abs(a) < 1e-9:
        return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    return (cx / (6 * a), cy / (6 * a))


CUTS = sorted(D["cuts"], key=lambda c: (min(p[0] for p in cut_points(c)), -c["area"]))
LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"
for i, c in enumerate(CUTS):
    c["letter"] = LETTERS[i]
    c["pts"] = cut_points(c)
HOLES = sorted(D["holes"], key=lambda h: (round(h["centre"][0], 1), round(h["centre"][1], 1), -h["diameter"]))
for i, h in enumerate(HOLES):
    h["tag"] = "H%d" % (i + 1)

# Which side shows more of the cuts: the plan is drawn from that side.
top = bot = 0
for c in CUTS:
    for a, b in c["zrRanges"]:
        top += abs(b - T) < 1e-4
        bot += abs(a) < 1e-4
for h in HOLES:
    top += abs(h["zr"][1] - T) < 1e-4
    bot += abs(h["zr"][0]) < 1e-4
PLAN_KEY = "plan" if top >= bot else "under"  # first angle: "plan" below the front view, "under" above
PLAN_SIGN = 1 if PLAN_KEY == "plan" else -1  # v = PLAN_SIGN * y

# x features and whether the overall scale can carry them
xfeat = []
for c in CUTS:
    for (x, y) in c["pts"]:
        if not is_corner(x, y):
            xfeat.append((x, y, c["letter"]))
for h in HOLES:
    xfeat.append((h["centre"][0], h["centre"][1], h["tag"]))
S, SNAME = choose_scale(L, 240)
xs_sorted = sorted({round(x, 1) for x, _, _ in xfeat} | {0.0, round(L, 1)})
min_gap = min([b - a for a, b in zip(xs_sorted, xs_sorted[1:])] or [99]) * S
details = []
if min_gap < 2.5:
    # cluster the x features at each end; a detail of each end at a larger scale
    gapcut = 0.2 * L
    left = [x for x in xs_sorted if x <= L / 2]
    right = [x for x in xs_sorted if x > L / 2]
    lend = 0.0
    for a, b in zip(left, left[1:]):
        if b - a > gapcut:
            break
        lend = b
    rstart = L
    for a, b in zip(reversed(right[:-1]), reversed(right)):
        if b - a > gapcut:
            break
        rstart = a
    span = max(lend, L - rstart) * 1.1 + 10
    S2, S2NAME = choose_scale(span, 80)
    details = [("datum end", 0.0, min(L, lend * 1.1 + 10)), ("far end", max(0.0, rstart - (L - rstart) * 0.1 - 10), L)]
    S = 0.1 if L * 0.1 <= 236 and S2 / 0.1 >= 4 else S
    SNAME = dict(SCALES)[S]

# ------------------------------------------------------------------ layout
X0 = 36.0  # left edge of the views (room for z ordinates on the left)
TOP = 22.0
views = {}
if PLAN_KEY == "plan":
    front_top = TOP
    front = View("front", S, X0, front_top + T * S)
    plan_top = front_top + T * S + (17 if not details else 9)
    plan = View(PLAN_KEY, S, X0, plan_top + W * S)
else:
    plan_top = TOP + (0 if details else 12)
    plan = View(PLAN_KEY, S, X0, plan_top)  # v = -y: y = 0 at the top edge
    front_top = plan_top + W * S + (17 if not details else 8)
    front = View("front", S, X0, front_top + T * S)
plan_bottom = plan_top + W * S
row3 = max(plan_bottom, front_top + T * S) + (11 if not details else 12)


# ------------------------------------------------------------------ dimension rows
def x_rows(view, items, edge_lo, edge_hi, face_edge_low):
    """Ordinate x values on a plan-type view. items: (x, y). Rows on both long sides of the view.
    edge_lo/hi: paper y of the view's top and bottom edges."""
    rows = {"fe": {}, "far": {}}
    for x, y in items:
        key = round(x, 1)
        side = "fe" if y <= W / 2 + 1e-6 else "far"
        rows[side].setdefault(key, []).append(y)
    for k in list(rows["far"]):
        if k in rows["fe"]:
            rows["fe"][k] += rows["far"].pop(k)
    # face edge row: on the side of the view where y = 0 is drawn
    fe_paper_y = view.p(0, 0)[1]
    far_paper_y = view.p(0, PLAN_SIGN * W)[1]
    for side, edge_y, other_y in (("fe", fe_paper_y, far_paper_y), ("far", far_paper_y, fe_paper_y)):
        vals = sorted(rows[side])
        if not vals:
            continue
        outward = 1 if edge_y > other_y else -1  # +1: row below the view
        px = [view.p(v, 0)[0] for v in vals]
        lo, hi = (view.ox + view.urange[0] * view.s - 2, view.ox + view.urange[1] * view.s + 2) if view.urange else (-1e9, 1e9)
        qx = spread(px, 3.1, lo, hi)
        for v, x_p, x_q in zip(vals, px, qx):
            ys = rows[side][v]
            # extension from the feature point nearest this side
            yfeat = min(ys) if side == "fe" else max(ys)
            fy = view.p(v, PLAN_SIGN * yfeat)[1]
            on_edge = abs(fy - edge_y) < 1e-6
            y_start = edge_y + outward * 1.0 if on_edge else fy
            y1 = edge_y + outward * 3.0
            y2 = edge_y + outward * 5.5
            y3 = edge_y + outward * 6.5
            poly([(x_p, y_start), (x_p, y1), (x_q, y2), (x_q, y3)], THIN)
            if outward > 0:
                text(x_q + 0.9, y3 + 0.5, f1(v), anchor="end", rot=-90)
            else:
                text(x_q + 0.9, y3 - 0.5, f1(v), anchor="start", rot=-90)
        # the origin of the row: the datum end
        if not view.urange or view.urange[0] <= 0:
            ox_, _ = view.p(0, 0)
            circle(ox_, edge_y + outward * 3.0, 0.7)
            line(ox_, edge_y + outward * 1.0, ox_, edge_y + outward * 2.3, THIN)
            text(ox_ - 1.2, edge_y + outward * 3.0 + 0.9, "0", anchor="end")


def y_column(view, items, right_x, u_max):
    """Ordinate y values to the right of a plan-type view. items: (x, y) feature points."""
    by = {}
    for x, y in items:
        k = round(y, 1)
        by[k] = max(by.get(k, -1e9), x)
    by.setdefault(0.0, u_max)
    by.setdefault(round(W, 1), u_max)
    vals = sorted(by)
    py = [view.p(0, PLAN_SIGN * v)[1] for v in vals]
    qy = spread(py, 3.0)
    for v, y_p, y_q in zip(vals, py, qy):
        fx = view.p(min(by[v], u_max), 0)[0]
        on_edge = abs(min(by[v], u_max) - u_max) < 1e-6
        x_start = right_x + 1.0 if on_edge else fx
        poly([(x_start, y_p), (right_x + 3, y_p), (right_x + 5.5, y_q), (right_x + 6.5, y_q)], THIN)
        text(right_x + 7, y_q + 0.9, f1(v) if v else "0", anchor="start")
        if not v:
            circle(right_x + 3, y_p, 0.7)


def z_column(view, left_x, zvals):
    vals = sorted({round(z, 1) for z in zvals} | {0.0, round(T, 1)})
    py = [view.p(0, zr_of(v))[1] for v in vals]
    qy = spread(py, 3.0)
    for v, y_p, y_q in zip(vals, py, qy):
        poly([(left_x - 1.0, y_p), (left_x - 3, y_p), (left_x - 5.5, y_q), (left_x - 6.5, y_q)], THIN)
        text(left_x - 7, y_q + 0.9, f1(v) if v else "0", anchor="end")
        if not v:
            circle(left_x - 3, y_p, 0.7)


def arrow(x, y, dx, dy, size=2.0):
    """Open arrowhead at (x, y) pointing along (dx, dy)."""
    n = math.hypot(dx, dy)
    dx, dy = dx / n, dy / n
    a = math.radians(15)
    for sgn in (1, -1):
        rx = -dx * math.cos(a) + sgn * dy * math.sin(a)
        ry = -dy * math.cos(a) - sgn * dx * math.sin(a)
        line(x, y, x + rx * size, y + ry * size, THIN)


def linear_dim(x1, x2, y, label):
    line(x1, y, x2, y, THIN)
    arrow(x1, y, -1, 0)
    arrow(x2, y, 1, 0)
    text((x1 + x2) / 2, y - 0.8, label, anchor="middle")


def label(x, y, s, size=SMALL, anchor="start"):
    text(x, y, s, size=size, anchor=anchor)


def free_spot(px, py, placed, holes, vlines):
    """Move a label off hole centres, vertical construction lines and other labels."""
    for _ in range(12):
        bad = [q for q in placed if math.hypot(px - q[0], py - q[1]) < 4.5]
        bad += [q for q in holes if math.hypot(px - q[0], py - q[1]) < 6.0]
        bad += [(x, py) for x in vlines if abs(px - x) < 3.0]
        if not bad:
            break
        px += 5.0
    return px, py


# ------------------------------------------------------------------ marks
def face_side_mark(cx, cy, r=2.2):
    """The face side mark: a loop with its tail running to the face edge (drawn in paper units)."""
    pts = []
    for k in range(25):
        t = 2 * math.pi * k / 24
        pts.append((cx + r * 0.8 * math.sin(t), cy - r * (1 - math.cos(t)) * 0.6))
    poly(pts, 0.3)
    line(cx, cy, cx, cy + r, 0.3)


def face_edge_mark(ax, ay, up=-1, h=3.0, w=1.6):
    """The face edge mark: an inverted V whose point touches the face side arris."""
    poly([(ax - w, ay + up * h), (ax, ay), (ax + w, ay + up * h)], 0.3)


def datum_mark(x, y, up=-1):
    poly([(x, y), (x - 1.6, y + up * 2.8), (x + 1.6, y + up * 2.8)], 0.25, closed=True)


# ------------------------------------------------------------------ draw: front view
fr_lo, fr_hi = front.p(0, T)[1], front.p(0, 0)[1]
poly([front.p(0, 0), front.p(L, 0), front.p(L, T), front.p(0, T)], THIN, PHANTOM, closed=True)
front.draw()
zvals = [z for c in CUTS for r in c["zRanges"] for z in r] + [z for h in HOLES for z in h["z"]]
z_column(front, X0, zvals)
# face side and face edge marks in the front view (the face edge is seen face-on)
fs_y = front.p(0, zr_of(0))[1]
ux = X0 + 0.42 * L * S
face_edge_mark(ux, fs_y, up=-1 if not FSU else 1, h=min(4.0, T * S * 0.6))
text(ux - 2.5, fs_y + (3.3 if not FSU else -1.2), "face side", size=SMALL, anchor="end")
text(ux + 4.5, fs_y + (-1.2 if not FSU else 3.3), "face edge", size=SMALL)
# overall length
yl = min(fr_lo, plan_top) - 6
line(X0, fr_lo - 1 if fr_lo < plan_top else plan_top - 1, X0, yl - 1.5, THIN)
line(X0 + L * S, fr_lo - 1 if fr_lo < plan_top else plan_top - 1, X0 + L * S, yl - 1.5, THIN)
linear_dim(X0, X0 + L * S, yl, f1(L))
datum_mark(X0, yl - 2.5)
text(X0 + 2.5, yl - 3.2, ("datum end: the square end of the blank" if BLANK_END else "datum end"), size=SMALL)
text(X0 + L * S, yl - 3.2, "View on the face edge", size=SMALL, anchor="end")
# layer numbers when the cuts' z bands tile the thickness (a finger joint): number them from the face side
bands = sorted({(round(a, 4), round(b, 4)) for c in CUTS for a, b in c["zRanges"] if len(c["zRanges"]) > 1})
LAYERS = {}
if bands and abs(bands[0][0]) < 1e-4 and abs(bands[-1][1] - T) < 1e-4 and all(abs(p[1] - q[0]) < 1e-4 for p, q in zip(bands, bands[1:])):
    for i, (a, b) in enumerate(bands):
        LAYERS[(a, b)] = i + 1
        ym = front.p(0, zr_of((a + b) / 2))[1]
        text(X0 + L * S + 2, ym + 0.8, "layer %d" % (i + 1), size=SMALL)

# ------------------------------------------------------------------ draw: plan
poly([plan.p(0, 0), plan.p(L, 0), plan.p(L, PLAN_SIGN * W), plan.p(0, PLAN_SIGN * W)], THIN, PHANTOM, closed=True)
plan.draw()
pl_lo, pl_hi = min(plan.p(0, 0)[1], plan.p(0, PLAN_SIGN * W)[1]), max(plan.p(0, 0)[1], plan.p(0, PLAN_SIGN * W)[1])
plan_name = "View from above" if PLAN_KEY == "plan" else "View from below"
fe_y = plan.p(0, 0)[1]
text(X0 + L * S, pl_hi + 15.5 if not details else pl_hi + 4.2, plan_name + " (face edge at the %s)" % ("bottom" if PLAN_SIGN > 0 else "top"),
     size=SMALL, anchor="end")
for h in HOLES:
    cx, cy = plan.p(h["centre"][0], PLAN_SIGN * h["centre"][1])
    r = h["diameter"] / 2 * S
    line(cx - r - 1, cy, cx + r + 1, cy, THIN, CHAIN)
    line(cx, cy - r - 1, cx, cy + r + 1, THIN, CHAIN)

if not details:
    x_rows(plan, [(x, y) for x, y, _ in xfeat], pl_lo, pl_hi, True)
    y_column(plan, [(x, y) for x, y, _ in xfeat] + [(L, 0)], X0 + L * S, L)
    # cut letters
    placed = []
    for c in CUTS:
        gx, gy = poly_centroid(c["pts"])
        px, py = free_spot(*plan.p(gx, PLAN_SIGN * gy), placed, [plan.p(h["centre"][0], PLAN_SIGN * h["centre"][1]) for h in HOLES],
                           [plan.p(L / 2, 0)[0]])
        placed.append((px, py))
        circle(px, py, 1.7, THIN)
        text(px, py + 0.8, c["letter"], size=SMALL, anchor="middle")
    for h in HOLES:
        cx, cy = plan.p(h["centre"][0], PLAN_SIGN * h["centre"][1])
        line(cx + 1.2, cy - 1.2, cx + 4, cy - 4, THIN)
        text(cx + 4.3, cy - 4.3, h["tag"], size=SMALL)
else:
    # only the overall ends; everything else in the details
    for nm, a, b in details:
        pa, pb = plan.p(a, 0)[0], plan.p(b, 0)[0]
        poly([(pa, pl_lo - 1.5), (pb, pl_lo - 1.5), (pb, pl_hi + 1.5), (pa, pl_hi + 1.5)], THIN, CHAIN, closed=True)
        text((pa + pb) / 2, pl_lo - 2.5, "detail: " + nm, size=SMALL, anchor="middle")

# angles of the angled edges, once per direction, on the plan
seen = set()
for c in CUTS:
    pts = c["pts"]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        dx, dy = x1 - x0, y1 - y0
        if abs(dx) < 1e-6 or abs(dy) < 1e-6:
            continue
        if abs(abs(dy) - W) > 1e-4:
            continue  # only full-width lines: those meet both arrises
        ang = math.degrees(math.atan2(abs(dx), abs(dy)))
        sgn = 1 if dx * dy > 0 else -1
        key = (round(ang, 1), sgn)
        if key in seen or details:
            continue
        seen.add(key)
        # the line's end on the face edge, and a square line from there
        bx, by = (x0, y0) if abs(y0) < 1e-4 else (x1, y1)
        tx, ty = (x1, y1) if abs(y0) < 1e-4 else (x0, y0)
        P = plan.p(bx, 0)
        Q = plan.p(tx, PLAN_SIGN * ty)
        R = 11.0
        sq = (P[0], P[1] - PLAN_SIGN * R)
        line(P[0], P[1], sq[0], sq[1], THIN, CHAIN)
        a0 = math.atan2(sq[1] - P[1], sq[0] - P[0])
        a1 = math.atan2(Q[1] - P[1], Q[0] - P[0])
        arc = [(P[0] + R * 0.8 * math.cos(a0 + (a1 - a0) * k / 12), P[1] + R * 0.8 * math.sin(a0 + (a1 - a0) * k / 12))
               for k in range(13)]
        poly(arc, THIN)
        left = Q[0] < P[0]
        text(P[0] + (1.4 if left else -1.4), P[1] - PLAN_SIGN * R * 0.55, f1(ang) + "°", size=SMALL,
             anchor="start" if left else "end")

# cutting plane A-A at mid-length (only when there is no detail row)
if not details:
    xa = plan.p(L / 2, 0)[0]
    line(xa, pl_lo - 3, xa, pl_hi + 3, THIN, CHAIN)
    for yy, s_ in ((pl_lo - 3, -1), (pl_hi + 3, 1)):
        line(xa, yy, xa, yy + s_ * -2.5, 0.5)
        line(xa, yy, xa + 4, yy, THIN)
        arrow(xa + 4, yy, 1, 0, 1.6)
        text(xa + 5.0, yy + 0.9, "A", size=TXT)

# ------------------------------------------------------------------ row 3: details or section
notes_box = None
if details:
    dx0 = X0
    dtop = row3 + 9
    for nm, a, b in details:
        dv = View(PLAN_KEY, S2, dx0 - a * S2, dtop + (W * S2 if PLAN_SIGN > 0 else 0), urange=(a, b))
        dv.draw()
        # break lines at the cut ends of the detail
        for u in (a, b):
            if 1e-6 < u < L - 1e-6:
                px = dv.p(u, 0)[0]
                line(px, dtop - 1.5, px, dtop + W * S2 + 1.5, THIN, CHAIN)
        items = [(x, y) for x, y, _ in xfeat if a - 1e-6 <= x <= b + 1e-6]
        lo_y, hi_y = dtop, dtop + W * S2
        x_rows(dv, items, lo_y, hi_y, True)
        y_column(dv, items, dv.p(b, 0)[0], b)
        dplaced = []
        for c in CUTS:
            inside = [p for p in c["pts"] if a - 1e-6 <= p[0] <= b + 1e-6]
            if not inside:
                continue
            gx, gy = poly_centroid(c["pts"])
            gx = min(max(gx, a + 3), b - 3)
            px, py = free_spot(*dv.p(gx, PLAN_SIGN * gy), dplaced, [dv.p(h["centre"][0], PLAN_SIGN * h["centre"][1]) for h in HOLES], [])
            dplaced.append((px, py))
            circle(px, py, 1.7, THIN)
            text(px, py + 0.8, c["letter"], size=SMALL, anchor="middle")
        for h in HOLES:
            if a <= h["centre"][0] <= b:
                cx, cy = dv.p(h["centre"][0], PLAN_SIGN * h["centre"][1])
                r = h["diameter"] / 2 * S2
                line(cx - r - 1, cy, cx + r + 1, cy, THIN, CHAIN)
                line(cx, cy - r - 1, cx, cy + r + 1, THIN, CHAIN)
                ang = -0.8 if h["diameter"] > 20 else -0.5
                lx, ly = cx + (r + 0.5) * math.cos(ang), cy + (r + 0.5) * math.sin(ang)
                line(lx, ly, lx + 3, ly - 3 - (2 if h["diameter"] > 20 else 0), THIN)
                text(lx + 3.3, ly - 3.3 - (2 if h["diameter"] > 20 else 0), h["tag"], size=SMALL)
        text(dx0, dtop + W * S2 + 16.0, "Detail, %s, %s (%s)" % (nm, plan_name.lower(), S2NAME), size=SMALL)
        DETAIL_BOTTOM = dtop + W * S2 + 16.0
        dx0 += (b - a) * S2 + 26
    notes_box = (dx0 - 4, row3 + 2, 287 - (dx0 - 4))
else:
    # section A-A at mid-length, seen from the datum end, at the largest scale that fits 70 x 48
    S3, S3NAME = choose_scale(max(W / 70.0, T / 48.0) * 1.0, 1.0)
    for s_, n_ in SCALES:
        if W * s_ <= 70 and T * s_ <= 48:
            S3, S3NAME = s_, n_
            break
    sx0, sy0 = X0 + 4 + W * S3, row3 + 13 + T * S3  # paper of (y = 0, zr = 0); u = -y
    loops = [[(sx0 - y * S3, sy0 - z * S3) for y, z in lp] for lp in D["sectionMid"]]
    d = " ".join("M" + " L".join("%.3f %.3f" % p for p in lp) + " Z" for lp in loops)
    EL.append('<clipPath id="secA"><path d="%s" clip-rule="evenodd"/></clipPath>' % d)
    hatch = []
    x_lo, x_hi = sx0 - W * S3, sx0
    k = x_lo - T * S3
    while k < x_hi:
        hatch.append('<line x1="%.3f" y1="%.3f" x2="%.3f" y2="%.3f" stroke-width="0.13"/>' % (k, sy0, k + T * S3 + 2, sy0 - T * S3 - 2))
        k += 2.0
    EL.append('<g clip-path="url(#secA)">%s</g>' % "".join(hatch))
    for lp in loops:
        poly(lp, VIS, closed=True)
    # y ordinates below (origin at the face edge, on the right), z ordinates on the left
    ys = sorted({round(y, 1) for lp in D["sectionMid"] for y, _ in lp})
    px = [sx0 - v * S3 for v in ys]
    qx = spread(px, 3.1)
    for v, a_, b_ in zip(ys, px, qx):
        st = sy0 - T * S3
        poly([(a_, st - 1), (a_, st - 3), (b_, st - 5.5), (b_, st - 6.5)], THIN)
        text(b_ + 0.9, st - 7, f1(v) if v else "0", anchor="start", rot=-90)
    zsv = sorted({round(zs_of(z), 1) for lp in D["sectionMid"] for _, z in lp})
    py = [sy0 - zr_of(v) * S3 for v in zsv]
    qy = spread(py, 3.0)
    for v, a_, b_ in zip(zsv, py, qy):
        lx = sx0 - W * S3
        poly([(lx - 1, a_), (lx - 3, a_), (lx - 5.5, b_), (lx - 6.5, b_)], THIN)
        text(lx - 7, b_ + 0.9, f1(v) if v else "0", anchor="end")
    face_edge_mark(sx0 + 0.0, sy0 - zr_of(0) * S3, up=-1 if not FSU else 1, h=2.5, w=1.2)
    text(sx0 - W * S3 - 12, sy0 + 4.5, "Section A–A (%s), seen from the datum end" % S3NAME, size=SMALL)
    text(sx0 + 2.0, sy0 - T * S3 / 2, "face edge", size=SMALL, rot=-90, anchor="middle")
    notes_box = (sx0 + 14, row3 + 2, 287 - (sx0 + 14))

# ------------------------------------------------------------------ pictorial (orientation only)
pv = D["views"]["pictorial"]
ext = pv["extent"]
pw, ph = ext[2] - ext[0], ext[3] - ext[1]
PB = (notes_box[0] + notes_box[2] - 62, notes_box[1] + 1, 60, 38) if details else (notes_box[0], notes_box[1] + 1, 62, 40)
sp = min(PB[2] / pw, PB[3] / ph)
pox = PB[0] + (PB[2] - pw * sp) / 2 - ext[0] * sp
poy = PB[1] + (PB[3] - ph * sp) / 2 + ext[3] * sp


def pp(u, v):
    return (pox + u * sp, poy - v * sp)


for name in ("visHard", "visOutline"):
    for pl in pv.get(name, []):
        poly([pp(*q) for q in pl], 0.25)
bx, by_, bz = pv["basis"]


def proj3(x, y, z):
    return pp(x * bx[0] + y * bx[1] + z * bx[2], x * by_[0] + y * by_[1] + z * by_[2])


zfs = 0.0 if not FSU else T  # working zr of the face side
# face side mark on the face side, its tail to the face edge; face edge mark on the face edge
xm = 0.42 * L
loop = []
for k in range(25):
    t = 2 * math.pi * k / 24
    loop.append(proj3(xm + 0.22 * W * math.sin(t), 0.25 * W + 0.18 * W * (1 - math.cos(t)), zfs))
poly(loop, 0.35)
poly([proj3(xm, 0.25 * W, zfs), proj3(xm, 0.0, zfs)], 0.35)
up = 1 if not FSU else -1
poly([proj3(xm - 0.15 * W, 0, zfs + up * 0.6 * T), proj3(xm, 0, zfs), proj3(xm + 0.15 * W, 0, zfs + up * 0.6 * T)], 0.35)
dpt = proj3(0, 0, zfs)
text(PB[0], PB[1] + PB[3] + 2.5, "Pictorial, not to scale, seen from the face side's side", size=SMALL)

# ------------------------------------------------------------------ notes
NB_X, NB_Y, NB_W = notes_box
not_stated = [
    "NOT STATED BY THIS SHEET (not in the model):",
    "· tolerances and fits: how tight the joint is (FR-06, FR-11, FR-13)",
    "· grain direction (assumed along the length, x)",
    "· allowances: the blank is the finished size, no oversize",
    "· quantity and which parts are identical (cut list)",
    "· finish, arrises, glue, fixings; order of work",
]
if BLANK_END:
    not_stated = ["Mark out every line from the blank's square datum end",
                  "before the first cut: the joints remove that end.", ""] + not_stated
if not details:
    for i, s_ in enumerate(not_stated):
        text(NB_X + 66, NB_Y + 8 + i * 3.1, s_, size=SMALL, weight="bold" if s_.startswith("NOT") else None)
else:
    # two columns under the details
    half = (len(not_stated) + 1) // 2
    for i, s_ in enumerate(not_stated):
        col, row = divmod(i, half)
        text(X0 + col * 95, DETAIL_BOTTOM + 4.0 + row * 3.0, s_, size=SMALL, weight="bold" if s_.startswith("NOT") else None)

# ------------------------------------------------------------------ cut and hole table (read back by the rebuild)
TB_X = 15.0
rows = []


def touches(c):
    xs = [p[0] for p in c["pts"]]
    ys = [p[1] for p in c["pts"]]
    t = []
    if min(xs) < 1e-4:
        t.append("datum end")
    if max(xs) > L - 1e-4:
        t.append("far end")
    if min(ys) < 1e-4 and max(ys) > W - 1e-4:
        t.append("full width")
    elif min(ys) < 1e-4:
        t.append("face edge")
    elif max(ys) > W - 1e-4:
        t.append("far edge")
    return t


for c in CUTS:
    zs = ", ".join("%s–%s" % (f1(a), f1(b)) for a, b in c["zRanges"])
    if is_rect(c["pts"]):
        xs = sorted({p[0] for p in c["pts"]})
        ys = sorted({p[1] for p in c["pts"]})
        shape = "x %s–%s  y %s–%s" % (f1(xs[0]), f1(xs[-1]), f1(ys[0]), f1(ys[-1]))
    else:
        shape = "  ".join("%s,%s" % (f1(x), f1(y)) for x, y in c["pts"])
    lay = [LAYERS.get((round(a, 4), round(b, 4))) for a, b in c["zRanges"]]
    tag = ("layers " + ", ".join(str(n) for n in lay) + "; ") if lay and all(lay) else ""
    rows.append((c["letter"], "z %s" % zs, shape, tag + ", ".join(touches(c))))
for h in HOLES:
    a, b = h["z"]
    mat = h.get("materialAround", [])
    lo = min([m[0] for m in mat] or [a])
    hi = max([m[1] for m in mat] or [b])
    if a <= lo + 1e-4 and b >= hi - 1e-4:
        how = "through"
    elif abs(b - T) < 1e-4 or abs(b - hi) < 1e-4:
        how = "%s deep from the %s" % (f1(b - a), "top" if not FSU else "underside")
    else:
        how = "%s deep from the %s" % (f1(b - a), "face side (underside)" if not FSU else "face side (top)")
    rows.append((h["tag"], "z %s–%s" % (f1(a), f1(b)), "Ø%s at x %s  y %s" % (f1(h["diameter"]), f1(h["centre"][0]), f1(h["centre"][1])), how))
PITCH = 2.85
lines_needed = sum(2 if len(r[2]) > 54 else 1 for r in rows)
TB_Y = 198.0 - 6.0 - lines_needed * PITCH
text(TB_X, TB_Y + 2.3, "REMOVE FROM THE BLANK   x from the datum end · y from the face edge · z from the face side", size=SMALL, weight="bold")
text(TB_X + 5, TB_Y + 5.2, "z bands", size=1.9)
text(TB_X + 38, TB_Y + 5.2, "region: x and y ranges, or corner points x,y in order", size=1.9)
text(TB_X + 103, TB_Y + 5.2, "notes", size=1.9)
y = TB_Y + 8.2
for k, zs, shape, note in rows:
    EL.append('<text class="cutrow" x="%.2f" y="%.2f" font-size="%.2f"><tspan font-weight="bold">%s</tspan>'
              '<tspan x="%.2f">%s</tspan><tspan x="%.2f">%s</tspan></text>'
              % (TB_X, y, SMALL, esc(k), TB_X + 5, esc(zs), TB_X + 38, esc(shape)))
    if len(shape) > 54:
        y += PITCH
    text(TB_X + 103, y, note, size=SMALL)
    y += PITCH

# ------------------------------------------------------------------ title block
TBX, TBY, TBW, TBH = 177.0, 166.0, 110.0, 34.0
poly([(TBX, TBY), (TBX + TBW, TBY), (TBX + TBW, TBY + TBH), (TBX, TBY + TBH)], 0.35, closed=True)
line(TBX, TBY + 8, TBX + TBW, TBY + 8, THIN)
text(TBX + 2, TBY + 5.8, "%s  %s" % (D["crafterId"], D["label"]), size=3.5, weight="bold")
text(TBX + 2, TBY + 11.5, "%s · blank %s × %s × %s (L × W × T)" % (D["material"] or "material not set", f1(L), f1(W), f1(T)), size=SMALL)
scales = "Scale %s" % SNAME + (", details %s" % S2NAME if details else ", section %s" % S3NAME)
text(TBX + 2, TBY + 15.0, scales + " · first-angle projection", size=SMALL)
text(TBX + 2, TBY + 18.5, "ALL DIMENSIONS IN MM", size=SMALL, weight="bold")
face_side_mark(TBX + 4, TBY + 22.2, 1.6)
text(TBX + 7, TBY + 23.2, "face side", size=SMALL)
face_edge_mark(TBX + 25, TBY + 24.0, up=-1, h=2.2, w=1.1)
text(TBX + 27.5, TBY + 23.2, "face edge", size=SMALL)
datum_mark(TBX + 47, TBY + 21.2, up=1)
text(TBX + 49.5, TBY + 23.2, "datum end", size=SMALL)
fs_where = "%s" % ("top" if FSU else "underside")
text(TBX + 2, TBY + 27.0, "Face side: the %s as fitted. Phantom line: the blank." % fs_where, size=SMALL)
text(TBX + 2, TBY + 31.0, "Drawn from the model geometry by spike S7. Not checked.", size=SMALL)
# first-angle symbol
sx, sy = TBX + 90, TBY + 16
poly([(sx, sy - 3), (sx + 6, sy - 1.8), (sx + 6, sy + 1.8), (sx, sy + 3)], THIN, closed=True)
circle(sx + 11, sy, 3, THIN)
circle(sx + 11, sy, 1.8, THIN)
line(sx - 1, sy, sx + 15, sy, THIN, CHAIN)

# frame
poly([(10, 10), (287, 10), (287, 200), (10, 200)], 0.5, closed=True)

svg = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">',
       '<rect x="0" y="0" width="297" height="210" fill="white"/>',
       '<g fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round">',
       '<g fill="black" stroke="none" font-family="%s">' % FONT]
texts = [e for e in EL if e.startswith("<text")]
others = [e for e in EL if not e.startswith("<text")]
svg[-1:] = []
svg += others
svg.append('</g><g fill="black" stroke="none" font-family="%s">' % FONT)
svg += texts
svg += ["</g>", "</svg>"]
open(OUT, "w").write("\n".join(svg) + "\n")
print("wrote", OUT, "plan view:", PLAN_KEY, "scale", SNAME, "details", [(n, round(a, 1), round(b, 1)) for n, a, b in details])
