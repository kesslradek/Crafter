#!/usr/bin/env python3
"""Spike S7: print the Markdown tables of docs/spikes/S7 from the extract and rebuild JSON files.

Any Python 3.  s7_report.py DIR NAME [NAME ...]  reads DIR/x/NAME.json and DIR/rb/NAME.json.
"""
import collections
import json
import os
import sys

base, names = sys.argv[1], sys.argv[2:]


def f1(v):
    return "%.1f" % v


print("| Part | Faces | Square to x / y / z | Angled (parallel to) | Cylinders | Other | Prismatic along x / y / z |")
print("| --- | --- | --- | --- | --- | --- | --- |")
for n in names:
    d = json.load(open(os.path.join(base, "x", n + ".json")))
    c = d["census"]
    sq = collections.Counter(f["axis"] for f in c if f["kind"] == "square")
    ang = collections.Counter(f["parallelTo"] for f in c if f["kind"] == "angled")
    comp = sum(1 for f in c if f["kind"] == "compound")
    cyl = [f for f in c if f["kind"].startswith("cylinder")]
    cyl_s = ", ".join(sorted("Ø%s %s%s" % (f1(f["diameter"]), "hole" if f["hole"] else "boss", "" if f["kind"] == "cylinder" else " oblique")
                             for f in cyl)) or "0"
    oth = collections.Counter(f["surface"] for f in c if f["kind"] == "other")
    angs = ", ".join("%d (%s)" % (v, k) for k, v in sorted(ang.items())) or "0"
    if comp:
        angs += "; %d compound" % comp
    pr = " / ".join(str(d["prismatic"][a]).lower() for a in "xyz")
    print("| %s %s | %d | %d / %d / %d | %s | %s | %s | %s |" % (
        d["crafterId"], d["label"], d["faceCount"], sq["x"], sq["y"], sq["z"], angs, cyl_s,
        ", ".join("%d %s" % (v, k) for k, v in oth.items()) or "0", pr))
print()
print("| Part | Face side | Face edge | Datum end | Front view |")
print("| --- | --- | --- | --- | --- |")
names_ax = {(1, 0): "y min", (1, 1): "y max", (2, 0): "z min", (2, 1): "z max"}
for n in names:
    d = json.load(open(os.path.join(base, "x", n + ".json")))
    r = d["references"]
    fs, fe, de = r["faceSide"], r["faceEdge"], r["datumEnd"]
    print("| %s | %s mm² surviving of %s (%.0f %%) | %s mm² of %s (%.0f %%) | %s | %s |" % (
        d["crafterId"], f1(fs["survivingArea"]), f1(fs["blankArea"]), 100 * fs["survivingFraction"],
        f1(fe["survivingArea"]), f1(fe["blankArea"]), 100 * fe["survivingFraction"],
        "blank's square end (no end face survives)" if r["blankEndDatum"] else "%s mm² of %s" % (f1(de["survivingArea"]), f1(de["blankArea"])),
        r["rules"]["frontView"]))
print()
print("| Part | Cuts | Holes | Model volume mm³ | Rebuilt from the sheet | Symmetric difference | Faces located | Worst face offset | Exact data |")
print("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
for n in names:
    p = os.path.join(base, "rb", n + ".json")
    if not os.path.exists(p):
        continue
    d = json.load(open(p))
    s, e = d["fromSheet"], d["exact"]
    print("| %s | %d | %d | %s | %s | %s mm³ (%.1e) | %d of %d | %.3f mm | symmetric difference %s mm³, %d of %d faces |" % (
        n, len(d["sheet"]["cuts"]), len(d["sheet"]["holes"]), f1(s["modelVolume"]), f1(s["rebuiltVolume"]),
        f1(s["onlyInModel"] + s["onlyInRebuilt"]), s["symmetricDiffFraction"], s["facesLocated"], s["modelFaces"],
        s["worstFaceDistMm"], f1(e["onlyInModel"] + e["onlyInRebuilt"]), e["facesLocated"], e["modelFaces"]))
