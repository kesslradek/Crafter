# Probe: open $PROBE_FILE, record its transient folder, then sleep far past any timeout.
# Used to check that the wrapper's process-group kill works and what a killed job leaves behind.
import os, json, time
import FreeCAD as App
d = App.openDocument(os.environ["PROBE_FILE"])
json.dump({"TransientDir": d.TransientDir, "transient_contents": sorted(os.listdir(d.TransientDir))}, open(os.environ["PROBE_OUT"], "w"), indent=1)
time.sleep(600)
