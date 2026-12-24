#!/usr/bin/env python3
"""Summarise a GLB file from its JSON chunk. Standard library only; run with any Python 3.

  glb_inspect.py FILE.glb [--full]

Prints JSON: file size, glTF asset block, extensions, scene roots, every node (name, mesh,
children, transform), every mesh with its primitive count and triangle count, and the
POSITION min/max of each mesh plus their union, which shows the units in use.
"""
import json, struct, sys


def read_glb(path):
    b = open(path, "rb").read()
    magic, version, length = struct.unpack_from("<4sII", b, 0)
    if magic != b"glTF":
        raise SystemExit(f"{path}: not a GLB (magic {magic!r})")
    chunks, off = [], 12
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", b, off)
        chunks.append((ctype, b[off + 8: off + 8 + clen]))
        off += 8 + clen
    js = json.loads(chunks[0][1].decode("utf-8"))
    return len(b), version, js, [(t.decode(), len(c)) for t, c in chunks]


def main():
    path = sys.argv[1]
    size, version, g, chunks = read_glb(path)
    acc = g.get("accessors", [])
    meshes = []
    lo, hi = [float("inf")] * 3, [float("-inf")] * 3
    for i, m in enumerate(g.get("meshes", [])):
        tris, mn, mx = 0, None, None
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += acc[p["indices"]]["count"] // 3
            pa = acc[p["attributes"]["POSITION"]] if "POSITION" in p.get("attributes", {}) else None
            if pa and "min" in pa:
                mn = pa["min"] if mn is None else [min(a, b) for a, b in zip(mn, pa["min"])]
                mx = pa["max"] if mx is None else [max(a, b) for a, b in zip(mx, pa["max"])]
        if mn:
            lo = [min(a, b) for a, b in zip(lo, mn)]
            hi = [max(a, b) for a, b in zip(hi, mx)]
        meshes.append({"index": i, "name": m.get("name"), "primitives": len(m.get("primitives", [])),
                       "triangles": tris, "attributes": sorted({k for p in m.get("primitives", []) for k in p.get("attributes", {})}),
                       "position_min": mn, "position_max": mx,
                       "position_extent": [round(b - a, 4) for a, b in zip(mn, mx)] if mn else None})
    nodes = [{"index": i, "name": n.get("name"), "mesh": n.get("mesh"), "children": n.get("children"),
              **{k: n[k] for k in ("matrix", "translation", "rotation", "scale") if k in n}}
             for i, n in enumerate(g.get("nodes", []))]
    out = {
        "file": path, "bytes": size, "glb_version": version, "chunks": chunks,
        "asset": g.get("asset"), "extensionsUsed": g.get("extensionsUsed"),
        "scene": g.get("scene"), "scenes": g.get("scenes"),
        "node_count": len(nodes), "mesh_count": len(meshes),
        "nodes_with_mesh": sum(1 for n in nodes if n["mesh"] is not None),
        "materials": len(g.get("materials", [])),
        "union_position_min": lo if meshes else None, "union_position_max": hi if meshes else None,
        "union_extent_local": [round(b - a, 4) for a, b in zip(lo, hi)] if meshes and lo[0] != float("inf") else None,
        "nodes": nodes, "meshes": meshes,
    }
    if "--full" not in sys.argv:
        out["meshes"] = meshes[:8]
        out["nodes"] = nodes[:40]
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
