#!/usr/bin/env python3
"""Print the S2 evidence JSON written by s2_table.FCMacro as Markdown tables. Any Python 3."""
import json, sys

d = json.load(open(sys.argv[1]))
f = lambda v: " × ".join(f"{x:.1f}" for x in v)
print("| ID | Label | Axis-aligned box, mm | Finished size, mm | Method | Principal axes only, mm | ms |")
print("| --- | --- | --- | --- | --- | --- | --- |")
for r in d["rows"]:
    p = f(r["principalOnlyMm"]) if r["principalOnlyMm"] else "n/a"
    print(f"| {r['id'] or '(' + r['object'] + ')'} | {r['label']} | {f(r['aabbMm'])} | {' × '.join(f'{x:.3f}' for x in r['sizesMm'])} | {r['method']} | {p} | {r['ms']:.1f} |")
print(f"\nTotal for {len(d['rows'])} solids: {d['totalMs']:.0f} ms\n")
if not d["robustness"]:
    sys.exit(0)
print("| Object | Finished size, mm | Turns | Worst deviation, mm |")
print("| --- | --- | --- | --- |")
for r in d["robustness"]:
    print(f"| {r['object']} | {' × '.join(f'{x:.3f}' for x in r['sizesMm'])} | {r['turns']} | {r['worstDeviationMm']:.2e} |")
print()
