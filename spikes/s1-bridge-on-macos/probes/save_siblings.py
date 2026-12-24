# Probe: what appears beside a .FCStd when a headless job saves it in place, and when it saves to a new path.
# Env: PROBE_FILE (a scratch copy), PROBE_OUT (json). Run only on a scratch copy.
import os, json
import FreeCAD as App
f = os.environ["PROBE_FILE"]; folder = os.path.dirname(f); ls = lambda: sorted(os.listdir(folder))
r = {"before": ls()}
d = App.openDocument(f)
d.getObject("Params").touch(); d.recompute()
d.save(); r["after_save_1"] = ls()
d.save(); r["after_save_2"] = ls()
d.saveAs(os.path.join(folder, "copy_saved_as.FCStd")); r["after_saveAs"] = ls()
p = App.ParamGet("User parameter:BaseApp/Preferences/Document")
r["prefs"] = {k: (p.GetBool(k, True), p.GetBool(k, False)) if k.startswith("Create") else p.GetInt(k, -1) for k in ("CreateBackupFiles", "CountBackupFiles", "CompressionLevel")}
App.closeDocument(d.Name); r["after_close"] = ls()
json.dump(r, open(os.environ["PROBE_OUT"], "w"), indent=1)
