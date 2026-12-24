# Probe: open $PROBE_FILE, recompute everything, close WITHOUT saving.
# Writes timings and the folder listing before open, while open, and after close to $PROBE_OUT.
import os, json, time
import FreeCAD as App
f = os.environ["PROBE_FILE"]; folder = os.path.dirname(f)
ls = lambda: sorted(os.listdir(folder))
r = {"before": ls()}
t0 = time.monotonic(); d = App.openDocument(f); t1 = time.monotonic()
r["while_open"] = ls()
for o in d.Objects: o.touch()
d.recompute(); t2 = time.monotonic()
r["after_recompute"] = ls()
r["invalid_after_recompute"] = [o.Name for o in d.Objects if "Invalid" in o.State]
r["objects"] = len(d.Objects)
App.closeDocument(d.Name); t3 = time.monotonic()
r["after_close"] = ls()
r["open_s"] = round(t1 - t0, 3); r["recompute_all_s"] = round(t2 - t1, 3); r["close_s"] = round(t3 - t2, 3)
json.dump(r, open(os.environ["PROBE_OUT"], "w"), indent=1)
