"""Build the pinwheel lamp test model headless.

Run:  CRAFTER_FIXTURE_OUT=<folder> freecadcmd pinwheel_build.py
The file must not be called build.py: FreeCAD 26.3 would import its bundled `build` package instead and do nothing.
Writes headless.FCStd and lamp.step. Prints a check line for plank length 1400, 1200 and 1400 mm.
This model has NO CrafterId on any part: use it to test how Crafter handles unlinked geometry.
"""
import os
OUT=os.environ.get("CRAFTER_FIXTURE_OUT",os.getcwd())
import FreeCAD as App, Part, math
print(App.Version()[:3])
d=App.newDocument("PinwheelLamp")
s=d.addObject("Spreadsheet::Sheet","Params")
for i,(k,v) in enumerate([("plank_length","1400 mm"),("plank_width","140 mm"),("plank_thickness","22 mm"),("core","60 mm"),("base_size","320 mm"),("base_height","60 mm"),("globe_diameter","220 mm")],1):
    s.set(f"A{i}",k); s.set(f"B{i}","="+v); s.setAlias(f"B{i}",k)
d.recompute()
V=App.Vector
b=d.addObject("Part::Box","StoneBase"); b.Label="Stone base"
for p,e in(("Length","Params.base_size"),("Width","Params.base_size"),("Height","Params.base_height"),("Placement.Base.x","-Params.base_size/2"),("Placement.Base.y","-Params.base_size/2")): b.setExpression(p,e)
c="Params.core/2"
corner=[("-"+c,c),("-"+c,"-"+c),(c,"-"+c),(c,c)]
pl=[]
for i,(x,y) in enumerate(corner):
    o=d.addObject("Part::Box",f"Plank{i+1}"); o.Label=f"Oak plank {i+1}"
    o.Placement=App.Placement(V(),App.Rotation(V(0,0,1),90*i))
    for p,e in(("Length","Params.plank_width"),("Width","Params.plank_thickness"),("Height","Params.plank_length"),("Placement.Base.x",x),("Placement.Base.y",y),("Placement.Base.z","Params.base_height")): o.setExpression(p,e)
    pl.append(o)
g=d.addObject("Part::Sphere","Globe"); g.Label="Frosted globe"
g.setExpression("Radius","Params.globe_diameter/2")
g.setExpression("Placement.Base.z","Params.base_height+Params.plank_length+sqrt((Params.globe_diameter/2)^2-(Params.core/2)^2)")
def check(tag):
    d.recompute(); solids=[b]+pl+[g]
    ov=[(p.Name,q.Name,round(p.Shape.common(q.Shape).Volume,3)) for i,p in enumerate(solids) for q in solids[i+1:] if p.Shape.common(q.Shape).Volume>1e-3]
    z=max(o.Shape.BoundBox.ZMax for o in solids)
    print(tag,"valid",all(o.Shape.isValid() for o in solids),"overlaps",ov,"height",round(z,1), "plank",[pl[0].Shape.BoundBox.XLength,pl[0].Shape.BoundBox.YLength,pl[0].Shape.BoundBox.ZLength])
check("orig"); s.set("B1","=1200 mm"); check("1200"); s.set("B1","=1400 mm"); check("back")
d.saveAs(os.path.join(OUT,"headless.FCStd"))
import Import; Import.export([b]+pl+[g],os.path.join(OUT,"lamp.step"))
try: Import.export([b]+pl+[g],os.path.join(OUT,"lamp.glb")); print("glb ok")
except Exception as e: print("glb",e)
