"""Take four pictures of hex_pendant_test.FCStd. Needs the FreeCAD interface. Run after gui.py.
"""
import os
OUT=os.environ.get("CRAFTER_FIXTURE_OUT",os.getcwd())
import FreeCAD as App, FreeCADGui as Gui, os, time, traceback
from PySide import QtWidgets
L=open(os.path.join(OUT,"shots.log"),"w")
def spin(s):
    t=time.time()
    while time.time()-t<s: QtWidgets.QApplication.processEvents(); time.sleep(.02)
V=App.Vector
def main():
    d=App.openDocument(os.path.join(OUT,"hex_pendant_test.FCStd")); spin(2)
    print("visible on open",sum(1 for o in d.Objects if o.isDerivedFrom("Part::Feature") and o.ViewObject.Visibility),"parts",sum(1 for o in d.Objects if hasattr(o,"CrafterId")),"objects",len(d.Objects),file=L); L.flush()
    v=Gui.getDocument(d.Name).ActiveView
    def cam(target,direction,height,name,w,h,persp=False):
        dirv=V(*direction); dirv.normalize()
        v.setCameraType("Perspective" if persp else "Orthographic"); spin(.3)
        right=dirv.cross(V(0,0,1)); right.normalize(); up=right.cross(dirv); up.normalize(); back=dirv*-1
        rot=App.Rotation(App.Matrix(right.x,up.x,back.x,0, right.y,up.y,back.y,0, right.z,up.z,back.z,0, 0,0,0,1))
        pos=V(*target)-dirv*(height/0.5 if persp else 2500)
        kind="PerspectiveCamera" if persp else "OrthographicCamera"
        size="heightAngle 0.5" if persp else f"height {height}"
        v.setCamera(f"#Inventor V2.1 ascii\n{kind} {{ viewportMapping ADJUST_CAMERA position {pos.x} {pos.y} {pos.z} orientation {rot.Axis.x} {rot.Axis.y} {rot.Axis.z} {rot.Angle} nearDistance 1 farDistance 9000 aspectRatio 1 focalDistance 2500 {size} }}")
        spin(2); v.saveImage(fos.path.join(OUT,"{name}.png"),w,h,"White"); spin(.3); print("saved",name,file=L); L.flush()
    cam((0,0,335),(0.45,0.8,-0.33),1000,"view_whole",1000,1000)
    cam((0,0,290),(0.25,0.9,0.30),1150,"view_below",1000,1000,persp=True)
    cam((202,350,22),(-0.47,-0.82,-0.30),240,"view_joint",1200,800)
    cam((0,290,22),(0.12,0.95,0.22),150,"view_inside",1200,700)
try: main()
except Exception: traceback.print_exc(file=L)
L.close(); os._exit(0)
