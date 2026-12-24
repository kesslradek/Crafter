# Probe: open $PROBE_FILE, tessellate every Part::Feature at $PROBE_TOL mm, export them to $PROBE_GLB.
# Mirrors what pinwheel gui.py does, without the interface. Does not save the document.
import os
import FreeCAD as App, Import
d = App.openDocument(os.environ["PROBE_FILE"])
objs = [o for o in d.Objects if o.isDerivedFrom("Part::Feature")]
for o in objs: o.Shape.tessellate(float(os.environ.get("PROBE_TOL", "0.5")))
Import.export(objs, os.environ["PROBE_GLB"])
App.closeDocument(d.Name)
