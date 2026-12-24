# Probe: what FreeCAD does when a Label is set to a value another object already has. Does not save.
# Env: PROBE_FILE (a scratch copy of hex_pendant_test.FCStd), PROBE_OUT (json).
import os, json
import FreeCAD as App
d = App.openDocument(os.environ["PROBE_FILE"])
a, b = d.getObject("Segment1"), d.getObject("Segment2")
r = {"before": [a.Label, b.Label]}
a.Label = "P-002"; b.Label = "P-002"
r["after_setting_both_to_P-002"] = [a.Label, b.Label]
helper, seg3 = d.getObject("GrooveCutter"), d.getObject("Segment3")
helper.Label = "P-003"; seg3.Label = "P-003"
r["helper_then_part_set_to_P-003"] = [helper.Label, seg3.Label]
App.closeDocument(d.Name)
json.dump(r, open(os.environ["PROBE_OUT"], "w"), indent=1)
