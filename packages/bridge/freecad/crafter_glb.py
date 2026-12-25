# Writes parts.glb for the import job (roadmap P0.6, guidelines 7.2): one node per part, named by
# its CrafterId, each with one mesh of one primitive; then, since roadmap V1 D24, one node per
# unlinked solid (a solid with no CrafterId that looks like a part), named "unlinked:" and its
# FreeCAD object name, so a viewer can draw it apart from the parts. Every node carries glTF
# extras that say which it is:
#   part:     {"crafter": {"kind": "part", "crafterId": "P-001"}}
#   unlinked: {"crafter": {"kind": "unlinked", "objectName": "Box"}}
# Standard library only (struct, json, array).
#
# Why our own writer and not FreeCAD's Import.export: the exporter names nodes by Label, which
# FreeCAD silently makes unique (a second "P-002" becomes "P-003"), so node names would depend on
# relabelling a working copy correctly; it writes one primitive per B-rep face (331 for the hex
# pendant's 28 parts) and about twice the bytes. Here node names come straight from CrafterId and
# no label is touched. Numbers in packages/bridge/README.md.
#
# Coordinate convention of the file (stated once, in the README too):
#   glTF 2.0 as the specification says: metres, +Y up, right-handed.
#   A FreeCAD point (x, y, z) in mm is written as (x / 1000, z / 1000, -y / 1000).
#   Vertices are in world coordinates; nodes have no transform.
#
# Normals: per vertex, averaged over the triangles of the same B-rep face only, so edges between
# faces stay sharp and curved faces look smooth. FreeCAD's per-face triangulation is already
# oriented outwards (checked: the signed volume of every part's mesh equals its solid volume).

import array
import json
import math
import struct
import sys

GLB_MAGIC = 0x46546C67  # "glTF"
CHUNK_JSON = 0x4E4F534A  # "JSON"
CHUNK_BIN = 0x004E4942  # "BIN\0"
FLOAT = 5126
UNSIGNED_SHORT = 5123
UNSIGNED_INT = 5125
ARRAY_BUFFER = 34962
ELEMENT_ARRAY_BUFFER = 34963
TRIANGLES = 4


def to_gltf(x, y, z, scale):
    """FreeCAD axes (Z up) to glTF axes (Y up): (x, y, z) -> (x, z, -y), times scale."""
    return (x * scale, z * scale, -y * scale)


def part_mesh(shape, linear_deflection_mm, angular_deflection_rad=None):
    """Triangulate a shape and return (positions, normals, indices) as flat lists in glTF axes.

    Works on a copy without any triangulation stored in the file, so the result depends only on
    the shape and the deflections. Vertices are not shared between B-rep faces.

    angular_deflection_rad: the largest angle, in radians, between neighbouring facets of a curved
    face. Part.Shape.tessellate cannot be given one and uses about 0.05 rad, so every circle gets
    about 126 segments however small it is (spike S5: a 9 mm chain link was 31,752 triangles).
    When given, MeshPart triangulates the copy with both deflections, and face.tessellate below
    returns that stored triangulation (S5 checked the counts agree). None keeps the old behaviour.
    """
    work = shape.copy()  # copyMesh defaults to False: no stored triangulation comes along
    if angular_deflection_rad is None:
        work.tessellate(linear_deflection_mm)
    else:
        import MeshPart  # FreeCAD's own module; imported here so the rest stays plain Python

        MeshPart.meshFromShape(
            Shape=work,
            LinearDeflection=linear_deflection_mm,
            AngularDeflection=angular_deflection_rad,
            Relative=False,
        )
    positions, normals, indices = [], [], []
    for face in work.Faces:
        points, triangles = face.tessellate(linear_deflection_mm)
        base = len(positions) // 3
        sums = [[0.0, 0.0, 0.0] for _ in points]
        for a, b, c in triangles:
            pa, pb, pc = points[a], points[b], points[c]
            n = (pb - pa).cross(pc - pa)  # length is twice the area: area-weighted average
            for k in (a, b, c):
                sums[k][0] += n.x
                sums[k][1] += n.y
                sums[k][2] += n.z
            indices.extend((base + a, base + b, base + c))
        for p, (nx, ny, nz) in zip(points, sums):
            positions.extend(to_gltf(p.x, p.y, p.z, 0.001))
            length = math.sqrt(nx * nx + ny * ny + nz * nz)
            if length < 1e-30:  # only degenerate triangles touch it; glTF needs a unit normal
                nx, ny, nz, length = 0.0, 0.0, 1.0, 1.0
            normals.extend(to_gltf(nx / length, ny / length, nz / length, 1.0))
    return positions, normals, indices


class _Buffer:
    """The binary chunk being built: aligned byte views, and the accessors that describe them."""

    def __init__(self):
        self.data = bytearray()
        self.views = []
        self.accessors = []

    def add(self, values, typecode, component_type, accessor_type, target, with_bounds):
        """Append values as little-endian typed data; return the index of the new accessor."""
        packed = array.array(typecode, values)
        # Bounds of the stored (float32-rounded) values, as the specification requires for POSITION.
        bounds = (
            ([min(packed[i::3]) for i in range(3)], [max(packed[i::3]) for i in range(3)])
            if with_bounds
            else None
        )
        if sys.byteorder != "little":
            packed.byteswap()
        while len(self.data) % 4:
            self.data.append(0)
        self.views.append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(packed) * packed.itemsize, "target": target})
        self.data.extend(packed.tobytes())
        width = 3 if accessor_type == "VEC3" else 1
        accessor = {
            "bufferView": len(self.views) - 1,
            "componentType": component_type,
            "count": len(packed) // width,
            "type": accessor_type,
        }
        if bounds is not None:
            accessor["min"], accessor["max"] = bounds
        self.accessors.append(accessor)
        return len(self.accessors) - 1


UNLINKED_PREFIX = "unlinked:"


def write_glb(path, parts, linear_deflection_mm, unlinked=(), angular_deflection_rad=None):
    """Write a GLB file at path. parts: list of (crafter_id, shape); unlinked: list of
    (object_name, shape). Nodes are the parts in that order, then the unlinked solids in theirs.

    Returns a summary for the job result: node (parts only, as before D24), unlinked node,
    primitive, triangle and byte counts.
    """
    buffer = _Buffer()
    nodes, meshes = [], []
    triangles = 0
    counts = {"part": 0, "unlinked": 0}
    entries = [(crafter_id, {"kind": "part", "crafterId": crafter_id}, shape) for crafter_id, shape in parts]
    entries += [(UNLINKED_PREFIX + name, {"kind": "unlinked", "objectName": name}, shape) for name, shape in unlinked]
    for name, extras, shape in entries:
        positions, normals, indices = part_mesh(shape, linear_deflection_mm, angular_deflection_rad)
        if not indices:
            continue
        vertex_count = len(positions) // 3
        big = vertex_count > 65535
        pos = buffer.add(positions, "f", FLOAT, "VEC3", ARRAY_BUFFER, True)
        nor = buffer.add(normals, "f", FLOAT, "VEC3", ARRAY_BUFFER, False)
        idx = buffer.add(indices, "I" if big else "H", UNSIGNED_INT if big else UNSIGNED_SHORT, "SCALAR", ELEMENT_ARRAY_BUFFER, False)
        meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": pos, "NORMAL": nor}, "indices": idx, "mode": TRIANGLES}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "extras": {"crafter": extras}})
        counts[extras["kind"]] += 1
        triangles += len(indices) // 3
    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "Crafter bridge, import job",
            "extras": {
                "crafterConvention": "metres, Y up; FreeCAD mm (x, y, z) -> (x, z, -y) / 1000; world coordinates, no node transforms",
                "crafterNodes": "parts named by CrafterId, then unlinked solids named unlinked:<object name>; node extras.crafter.kind says which",
                "linearDeflectionMm": linear_deflection_mm,
            },
        },
        "scene": 0,
        "scenes": [{"name": "parts", "nodes": list(range(len(nodes)))} if nodes else {"name": "parts"}],
    }
    if nodes:
        while len(buffer.data) % 4:
            buffer.data.append(0)
        gltf.update(
            nodes=nodes,
            meshes=meshes,
            accessors=buffer.accessors,
            bufferViews=buffer.views,
            buffers=[{"byteLength": len(buffer.data)}],
        )
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b" " * (-len(json_bytes) % 4)
    chunks = struct.pack("<II", len(json_bytes), CHUNK_JSON) + json_bytes
    if nodes:
        chunks += struct.pack("<II", len(buffer.data), CHUNK_BIN) + bytes(buffer.data)
    blob = struct.pack("<III", GLB_MAGIC, 2, 12 + len(chunks)) + chunks
    with open(path, "wb") as handle:
        handle.write(blob)
    return {
        "nodeCount": counts["part"],
        "unlinkedNodeCount": counts["unlinked"],
        "primitiveCount": len(meshes),
        "triangleCount": triangles,
        "byteCount": len(blob),
        "jsonChunkByteCount": len(json_bytes),
    }
