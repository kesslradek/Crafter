# Probe: appends sys.argv and the open documents to $PROBE_OUT, so several runs or several
# script arguments in one run can be told apart.
import os, sys, json
import FreeCAD as App
with open(os.environ["PROBE_OUT"], "a") as f:
    f.write(json.dumps({"file": __file__, "argv": sys.argv, "documents": sorted(App.listDocuments())}) + "\n")
