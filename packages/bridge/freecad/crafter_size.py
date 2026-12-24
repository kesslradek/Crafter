# Finished size of a part, measured along the part's own axes (guidelines 7.2, FR-05; spike S2).
#
# The blank a part is cut from is the smallest box that holds it. A ring segment of the hex
# pendant sits at an angle in the assembly, so its axis-aligned box (271.4 x 410.0 x 45 mm) says
# nothing about its blank (473.4 x 60 x 45 mm). This module finds the box in the part's own frame.
#
# Method (spike S2):
#   1. Candidate frames. For every ordered pair of distinct planar-face normals (a, b): the frame
#      a, b made perpendicular to a, and their cross product. For every planar normal alone: that
#      normal and the principal axis of inertia most perpendicular to it. The principal axes of
#      inertia themselves. The global axes.
#   2. Ranking. Each frame is scored by the volume of the box around a point set: the B-rep
#      vertices plus points along every curved edge. This is exact for flat-faced parts and close
#      for the rest, and it is cheap.
#   3. Exact box. Every frame whose score is within 1 % of the best is measured exactly with
#      OCCT's optimal bounding box on the rotated shape (no triangulation); the smallest wins.
#
# The bridge does not know the grain, so none of the three sizes is called "length" (G6): they
# are reported sorted ascending, each with its direction.

import FreeCAD as App
import Part

# Two unit vectors closer than this (|a.b| > 1 - eps) count as the same direction.
PARALLEL_EPS = 1e-9
# Deflection, in mm, of the points sampled along curved edges for ranking frames.
EDGE_SAMPLE_MM = 0.1
# Frames scoring within this fraction of the best are measured exactly.
EXACT_SHORTLIST = 0.01


def _unit(v):
    """The vector scaled to length 1, or None when it is too short to have a direction."""
    length = v.Length
    if length < 1e-12:
        return None
    return App.Vector(v.x / length, v.y / length, v.z / length)


def _canonical(v):
    """The direction with its sign fixed: its largest component (first on a tie) is positive.

    Opposite normals of a slab then count as one direction, and output never flips sign between
    runs.
    """
    comps = [v.x, v.y, v.z]
    biggest = max(abs(c) for c in comps)
    for c in comps:
        if abs(c) >= biggest - 1e-12:
            return v if c > 0 else App.Vector(-v.x, -v.y, -v.z)
    return v


def _add_direction(directions, v):
    """Append a direction unless a parallel one is already in the list."""
    for d in directions:
        if abs(d.dot(v)) > 1 - PARALLEL_EPS:
            return
    directions.append(v)


def planar_normals(shape):
    """Distinct normal directions of the shape's planar faces, in face order."""
    directions = []
    for face in shape.Faces:
        if not isinstance(face.Surface, Part.Plane):
            continue
        u0, u1, v0, v1 = face.ParameterRange
        n = _unit(face.normalAt((u0 + u1) / 2, (v0 + v1) / 2))
        if n is not None:
            _add_direction(directions, _canonical(n))
    return directions


def principal_axes(shape):
    """The three principal axes of inertia of a single solid, or None for anything else."""
    if len(shape.Solids) != 1:
        return None
    props = shape.Solids[0].PrincipalProperties
    axes = [_unit(props[k]) for k in ("FirstAxisOfInertia", "SecondAxisOfInertia", "ThirdAxisOfInertia")]
    if any(a is None for a in axes):
        return None
    return axes


def _frame(a, b):
    """A right-handed orthonormal frame with first axis a and second axis b made perpendicular."""
    e1 = _unit(a)
    if e1 is None:
        return None
    e2 = _unit(b - e1 * b.dot(e1))
    if e2 is None:
        return None
    return (e1, e2, e1.cross(e2))


def candidate_frames(shape):
    """Every frame worth trying, with the name of the rule that produced it, in a fixed order."""
    normals = planar_normals(shape)
    principal = principal_axes(shape)
    frames = []
    for i, a in enumerate(normals):
        for j, b in enumerate(normals):
            if i != j:
                f = _frame(a, b)
                if f is not None:
                    frames.append((f, "planar-faces"))
    if principal is not None:
        for a in normals:
            # The principal axis most perpendicular to this normal completes the frame.
            p = min(principal, key=lambda axis: abs(axis.dot(a)))
            f = _frame(a, p)
            if f is not None:
                frames.append((f, "planar-face-and-principal-axis"))
        f = _frame(principal[0], principal[1])
        if f is not None:
            frames.append((f, "principal-axes"))
    frames.append(((App.Vector(1, 0, 0), App.Vector(0, 1, 0), App.Vector(0, 0, 1)), "global-axes"))
    return frames


def sample_points(shape):
    """B-rep vertices plus points along every curved edge, as (x, y, z) tuples."""
    points = [(v.X, v.Y, v.Z) for v in shape.Vertexes]
    for edge in shape.Edges:
        # A degenerate edge (the pole of a sphere) is a point and has no curve at all.
        if edge.Degenerated or isinstance(edge.Curve, Part.Line):
            continue
        for p in edge.discretize(Deflection=EDGE_SAMPLE_MM):
            points.append((p.x, p.y, p.z))
    return points


def _score(frame, points):
    """Volume of the box around the points in the given frame. Used only to rank frames."""
    extents = []
    for axis in frame:
        ax, ay, az = axis.x, axis.y, axis.z
        values = [x * ax + y * ay + z * az for (x, y, z) in points]
        extents.append(max(values) - min(values))
    return extents[0] * extents[1] * extents[2]


def exact_extents(shape, frame):
    """Exact extents of the shape along the three axes of a frame, in mm.

    The shape is rotated so that the frame lands on the global axes, then OCCT's optimal bounding
    box is taken from the exact geometry, without triangulation or tolerance enlargement.
    """
    e1, e2, e3 = frame
    m = App.Matrix(e1.x, e1.y, e1.z, 0, e2.x, e2.y, e2.z, 0, e3.x, e3.y, e3.z, 0, 0, 0, 0, 1)
    turned = shape.transformed(m)
    box = turned.optimalBoundingBox(False, False)
    return [box.XLength, box.YLength, box.ZLength]


def finished_size(shape):
    """Smallest box around the shape over the candidate frames.

    Returns a dict: sizesMm (ascending), axes (the direction of each size, sign-fixed, the third
    the cross product of the first two), method (the rule that produced the winning frame) and
    candidateCount. None for a shape with no vertices.
    """
    points = sample_points(shape)
    if not points:
        return None
    frames = candidate_frames(shape)
    scored = [(_score(f, points), k, f, method) for k, (f, method) in enumerate(frames)]
    best_score = min(s for s, _, _, _ in scored)
    shortlist = [entry for entry in scored if entry[0] <= best_score * (1 + EXACT_SHORTLIST) + 1e-9]
    best = None
    for _, k, f, method in shortlist:
        extents = exact_extents(shape, f)
        volume = extents[0] * extents[1] * extents[2]
        # Strictly smaller by more than noise; on a tie the earlier frame stays, so runs agree.
        if best is None or volume < best[0] * (1 - 1e-9):
            best = (volume, extents, f, method)
    _, extents, frame, method = best
    order = sorted(range(3), key=lambda i: (round(extents[i], 6), i))
    a1 = _canonical(frame[order[0]])
    a2 = _canonical(frame[order[1]])
    a3 = a1.cross(a2)
    return {
        "sizesMm": [extents[i] for i in order],
        "axes": [a1, a2, a3],
        "method": method,
        "candidateCount": len(frames),
    }


def principal_only_size(shape):
    """Extents in the principal-axes frame alone, sorted ascending. For the S2 comparison only."""
    principal = principal_axes(shape)
    if principal is None:
        return None
    f = _frame(principal[0], principal[1])
    return sorted(exact_extents(shape, f))

