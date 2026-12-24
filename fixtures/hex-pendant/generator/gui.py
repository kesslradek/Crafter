"""Set visibility and colours, then save hex_pendant_test.FCStd.

Needs the FreeCAD interface (a display). Run after hex_build.py:
  CRAFTER_FIXTURE_OUT=<folder> freecad gui.py          (Linux without a screen: prefix with xvfb-run -a)
A document built headless opens with every object hidden; this pass shows the 28 parts and hides the helpers.
"""
import os
OUT=os.environ.get("CRAFTER_FIXTURE_OUT",os.getcwd())
import FreeCAD as App, FreeCADGui as Gui, os, time, traceback
from PySide import QtWidgets
L=open(os.path.join(OUT,"gui.log"),"w")
def spin(s):
    t=time.time()
    while time.time()-t<s: QtWidgets.QApplication.processEvents(); time.sleep(.02)
try:
    d=App.openDocument(os.path.join(OUT,"headless.FCStd")); spin(1)
    COL={"wood":(.79,.62,.40),"wood2":(.70,.52,.32),"Profile":(.72,.73,.74),"Diffuser":(1.0,.93,.74),"LEDStrip":(.98,.86,.45),"Driver":(.72,.45,.20),"Cable":(.55,.57,.60),"Gripper":(.76,.62,.30),"FeedCable":(.15,.14,.13)}
    for o in d.Objects:
        if o.isDerivedFrom("App::DocumentObjectGroup"): o.ViewObject.Visibility=True
    spin(.5)
    for o in d.Objects:
        if not o.isDerivedFrom("Part::Feature"): continue
        v=o.ViewObject; isp=hasattr(o,"CrafterId"); v.Visibility=isp
        if not isp: continue
        n=o.Name
        if n.startswith("Segment"): v.ShapeColor=COL["wood"] if int(n[-1])%2 else COL["wood2"]
        elif n=="Canopy": v.ShapeColor=COL["wood"]
        else:
            for key in("Profile","Diffuser","LEDStrip","Driver","FeedCable","Cable","Gripper"):
                if n.startswith(key): v.ShapeColor=COL[key]; break
        if n=="Driver": v.Transparency=45
        v.LineWidth=1.0
    d.recompute(); spin(1)
    v=Gui.getDocument(d.Name).ActiveView
    try: v.setAnimationEnabled(False)
    except Exception: pass
    v.viewIsometric(); spin(1); v.fitAll(); spin(1)
    print("before save visible",sum(1 for o in d.Objects if o.isDerivedFrom("Part::Feature") and o.ViewObject.Visibility),file=L)
    d.saveAs(os.path.join(OUT,"hex_pendant_test.FCStd"))
    print("visible",sum(1 for o in d.Objects if o.isDerivedFrom("Part::Feature") and o.ViewObject.Visibility),"of",len(d.Objects),file=L)
except Exception: traceback.print_exc(file=L)
L.close(); os._exit(0)
