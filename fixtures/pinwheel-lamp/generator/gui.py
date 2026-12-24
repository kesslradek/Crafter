"""Show the parts, set colours, save pinwheel_lamp_test.FCStd and lamp.glb. Needs the FreeCAD interface. Run after pinwheel_build.py.
"""
import os
OUT=os.environ.get("CRAFTER_FIXTURE_OUT",os.getcwd())
import FreeCAD as App, FreeCADGui as Gui, traceback, os
try:
    d=App.openDocument(os.path.join(OUT,"headless.FCStd"))
    print("visible on open",[o.ViewObject.Visibility for o in d.Objects if hasattr(o,"Shape")])
    for o in d.Objects:
        if not hasattr(o,"Shape"): continue
        v=o.ViewObject; v.Visibility=True
        v.ShapeColor=(.45,.45,.47) if "Base" in o.Name else (.72,.53,.33) if "Plank" in o.Name else (.97,.95,.88)
    d.recompute(); vw=Gui.ActiveDocument.ActiveView; vw.viewIsometric(); vw.fitAll()
    d.saveAs(os.path.join(OUT,"pinwheel_lamp_test.FCStd")); vw.saveImage(os.path.join(OUT,"fc.png"),700,1000,"White")
    for o in d.Objects:
        if hasattr(o,"Shape"): o.Shape.tessellate(0.5)
    import Import; Import.export([o for o in d.Objects if hasattr(o,"Shape")],os.path.join(OUT,"lamp.glb"))
    print("done",d.Label)
except Exception: traceback.print_exc()
os._exit(0)
