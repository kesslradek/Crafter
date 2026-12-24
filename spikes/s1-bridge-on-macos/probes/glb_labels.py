# Probe: export the hex pendant parts to GLB from an UNSAVED working copy, with each part's
# Label set to its CrafterId, with and without tessellating first. Does not save the document.
# Env: PROBE_FILE (a scratch copy of hex_pendant_test.FCStd), PROBE_DIR (output folder), PROBE_OUT (json).
import os, json, time
import FreeCAD as App, Import
d = App.openDocument(os.environ["PROBE_FILE"]); out = os.environ["PROBE_DIR"]
parts = [o for o in d.Objects if hasattr(o, "CrafterId")]
r = {"parts": len(parts)}
t = time.monotonic(); Import.export(parts, os.path.join(out, "untessellated_labels_original.glb")); r["export_untess_s"] = round(time.monotonic() - t, 3)
for o in parts: o.Label = o.CrafterId
r["labels_after_set"] = sorted(o.Label for o in parts)
t = time.monotonic()
for o in parts: o.Shape.tessellate(0.1)
r["tessellate_s"] = round(time.monotonic() - t, 3)
t = time.monotonic(); Import.export(parts, os.path.join(out, "tessellated_labels_ids.glb")); r["export_tess_s"] = round(time.monotonic() - t, 3)
App.closeDocument(d.Name)
json.dump(r, open(os.environ["PROBE_OUT"], "w"), indent=1)
