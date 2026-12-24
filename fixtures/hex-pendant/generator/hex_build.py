"""Build the hex pendant test fixture headless.

Run:  CRAFTER_FIXTURE_OUT=<folder> freecadcmd hex_build.py
The file must not be called build.py: FreeCAD 26.3 would import its bundled `build` package instead and do nothing.
Writes headless.FCStd, parts.json and build.log into the folder.
The model is fully parametric: every dimension is an expression on the Params sheet.
build.log must end with "ALL OK True parts 28".
"""
import os
OUT=os.environ.get("CRAFTER_FIXTURE_OUT",os.getcwd())
import FreeCAD as App, Part, math, json, sys
LOG=open(os.path.join(OUT,"build.log"),"w")
def print(*a):
    LOG.write(" ".join(str(x) for x in a)+"\n"); LOG.flush()
V=App.Vector
d=App.newDocument("HexPendant"); d.Label="Hex pendant test"; d.Comment="Crafter test and demo fixture: hexagonal ring pendant with exposed finger joints. All dimensions are driven by the Parameters sheet."; d.CreatedBy="Radek"
s=d.addObject("Spreadsheet::Sheet","Params"); s.Label="Parameters"
P=[("ring_af","700 mm","Ring: outer size across flats"),("sec_w","60 mm","Ring section: width, radial"),("sec_h","45 mm","Ring section: height (5 fingers)"),
("drop","600 mm","Top of ring to underside of canopy"),
("groove_w","17 mm","LED groove: height"),("groove_d","10 mm","LED groove: depth"),("groove_z","8 mm","LED groove: lower edge above ring underside"),
("prof_w","16 mm","LED profile: height"),("prof_d","7 mm","LED profile: depth"),("prof_wall","1.5 mm","LED profile: wall"),
("diff_t","1.5 mm","Diffuser: thickness"),("strip_w","10 mm","LED strip: width"),("strip_t","1.5 mm","LED strip: thickness"),
("canopy_af","200 mm","Canopy: size across flats"),("canopy_t","30 mm","Canopy: thickness"),
("pocket_l","160 mm","Driver pocket: length"),("pocket_w","48 mm","Driver pocket: width"),("pocket_d","22 mm","Driver pocket: depth"),
("driver_l","150 mm","Driver placeholder: length"),("driver_w","40 mm","Driver placeholder: width"),("driver_h","20 mm","Driver placeholder: height"),
("cable_d","1.5 mm","Suspension cable: diameter"),("cable_r_top","70 mm","Suspension cable: distance from canopy centre"),
("grip_d","10 mm","Cable gripper: diameter"),("grip_h","14 mm","Cable gripper: height"),
("feed_d","4 mm","Feed cable: diameter"),("feed_r_top","45 mm","Feed cable: distance from canopy centre"),
("entry_d","5 mm","Cable entry hole: diameter"),("entry_x","14 mm","Cable entry hole: offset along segment 1"),("entry_inset","7 mm","Cable entry hole: distance from inner face"),
("Ro","=ring_af / 2","Derived: centre to outer face"),("Ri","=ring_af / 2 - sec_w","Derived: centre to inner face"),
("k","=1 / sqrt(3)","Derived: tan 30 deg, sets the 120 deg corners"),("finger_h","=sec_h / 5","Derived: finger height"),
("seg_len","=2 * (ring_af / 2 + sec_w) * k","Derived: segment blank length, tip to tip"),
("led_len","=6 * 2 * (ring_af / 2 - sec_w + groove_d - prof_wall) * k","Derived: LED strip length")]
s.set("A1","Name"); s.set("B1","Value"); s.set("C1","What it sets")
for i,(n,v,c) in enumerate(P,2):
    s.set(f"A{i}",n); s.set(f"B{i}",v if v.startswith("=") else "="+v); s.setAlias(f"B{i}",n); s.set(f"C{i}",c)
s.setStyle("A1:C1","bold"); s.setColumnWidth("A",110); s.setColumnWidth("C",330)
d.recompute()
p=lambda n:"Params."+n
def ex(o,**kw):
    for k,v in kw.items(): o.setExpression(k.replace("__","."),v)
def wedge(name,label,rot,ymin,ymax,xmin,xmax,x2min,x2max,zmin,zmax):
    o=d.addObject("Part::Wedge",name); o.Label=label
    o.Placement=App.Placement(V(),App.Rotation(V(0,0,1),rot))
    ex(o,Ymin=ymin,Ymax=ymax,Xmin=xmin,Xmax=xmax,X2min=x2min,X2max=x2max,Zmin=zmin,Zmax=zmax,Z2min=zmin,Z2max=zmax); return o
def prism(name,label,apothem,z,h):
    o=d.addObject("Part::Prism",name); o.Label=label; o.Polygon=6
    ex(o,Circumradius=f"({apothem}) * 2 * Params.k",Height=h,Placement__Base__z=z); return o
PARTS=[]; n=[0]
def part(o,label,layer,material,kind="part",note=""):
    n[0]+=1; o.Label=label
    for prop,val,doc in(("CrafterId",f"P-{n[0]:03d}","Permanent part ID. Never reuse or renumber."),("CrafterLayer",layer,"Crafter layer"),("CrafterMaterial",material,"Material"),("CrafterKind",kind,"part or placeholder"),("CrafterNote",note,"Note shown with the part")):
        o.addProperty("App::PropertyString",prop,"Crafter",doc); setattr(o,prop,val)
    PARTS.append(o); return o
Ro,Ri,w,k,fh=p("Ro"),p("Ri"),p("sec_w"),p("k"),p("finger_h")
# ---- ring: six identical segments, finger-jointed at the 120 degree corners
cut_tool=prism("GrooveCutter","LED groove cutter",f"{Ri} + Params.groove_d",p("groove_z"),p("groove_w"))
hole=d.addObject("Part::Cylinder","EntryHole"); hole.Label="Cable entry hole cutter"
ex(hole,Radius="Params.entry_d / 2",Height="Params.sec_h - Params.groove_z - Params.groove_w + 2 mm",Placement__Base__x=p("entry_x"),Placement__Base__y=f"{Ri} + Params.entry_inset",Placement__Base__z="Params.groove_z + Params.groove_w - 1 mm")
for i in range(6):
    ws=[]
    for j in range(5):
        z0,z1=f"{j} * {fh}",f"{j+1} * {fh}"
        if j%2==0: a=(f"-{Ri} * {k}",f"({Ro} + {w}) * {k}",f"-({Ri} - {w}) * {k}",f"{Ro} * {k}")
        else:      a=(f"-({Ro} + {w}) * {k}",f"{Ri} * {k}",f"-{Ro} * {k}",f"({Ri} - {w}) * {k}")
        ws.append(wedge(f"Seg{i+1}_Finger{j+1}",f"Segment {i+1} finger layer {j+1}",-60*i,Ri,Ro,*a,z0,z1))
    fu=d.addObject("Part::MultiFuse",f"Seg{i+1}_Blank"); fu.Label=f"Segment {i+1} blank with fingers"; fu.Shapes=ws; fu.Refine=True
    c=d.addObject("Part::Cut",f"Seg{i+1}_Grooved" if i==0 else f"Segment{i+1}"); c.Base=fu; c.Tool=cut_tool; c.Refine=True
    if i==0:
        c.Label="Segment 1 grooved"; c2=d.addObject("Part::Cut","Segment1"); c2.Base=c; c2.Tool=hole; c2.Refine=True; c=c2
    part(c,f"Ring segment {i+1}","wood","Oak, European","part","Finger joints at both ends, 5 fingers. LED groove on the inner face."+(" Cable entry hole from the top." if i==0 else ""))
# ---- canopy
cp=prism("Canopy_Blank","Canopy blank",p("canopy_af")+" / 2","Params.sec_h + Params.drop",p("canopy_t"))
pk=d.addObject("Part::Box","Canopy_Pocket"); pk.Label="Driver pocket cutter"
ex(pk,Length=p("pocket_l"),Width=p("pocket_w"),Height="Params.pocket_d + 1 mm",Placement__Base__x="-Params.pocket_l / 2",Placement__Base__y="-Params.pocket_w / 2",Placement__Base__z="Params.sec_h + Params.drop + Params.canopy_t - Params.pocket_d")
can=d.addObject("Part::Cut","Canopy"); can.Base=cp; can.Tool=pk; can.Refine=True
part(can,"Canopy","wood","Oak, European","part","Pocket on the ceiling side holds the driver.")
# ---- LED profile, diffuser, strip
ya,yb=f"{Ri} + Params.groove_d - Params.prof_d",f"{Ri} + Params.groove_d"
z0,z1="Params.groove_z + (Params.groove_w - Params.prof_w) / 2","Params.groove_z + (Params.groove_w + Params.prof_w) / 2"
zi0,zi1=f"{z0} + Params.prof_wall",f"{z1} - Params.prof_wall"
prof=[];diff=[]
for i in range(6):
    o=wedge(f"Profile{i+1}_Outer",f"LED profile {i+1} outer",-60*i,ya,yb,f"-({ya}) * {k}",f"({ya}) * {k}",f"-({yb}) * {k}",f"({yb}) * {k}",z0,z1)
    yc0,yc1=f"{ya} - 1 mm",f"{yb} - Params.prof_wall"
    t=wedge(f"Profile{i+1}_Cavity",f"LED profile {i+1} cavity cutter",-60*i,yc0,yc1,f"-({yc0}) * {k} - 5 mm",f"({yc0}) * {k} + 5 mm",f"-({yc1}) * {k} - 5 mm",f"({yc1}) * {k} + 5 mm",zi0,zi1)
    c=d.addObject("Part::Cut",f"Profile{i+1}"); c.Base=o; c.Tool=t; c.Refine=True; prof.append(c)
for i,c in enumerate(prof): part(c,f"LED profile {i+1}","electrical","Aluminium, anodised","part","U-channel, mitred both ends, open towards the centre.")
for i in range(6):
    yd=f"{ya} + Params.diff_t"
    o=wedge(f"Diffuser{i+1}",f"Diffuser {i+1}",-60*i,ya,yd,f"-({ya}) * {k}",f"({ya}) * {k}",f"-({yd}) * {k}",f"({yd}) * {k}",zi0,zi1)
    part(o,f"Diffuser {i+1}","electrical","Opal polycarbonate","part","Clips into the profile.")
zs0="Params.groove_z + (Params.groove_w - Params.strip_w) / 2"
so=prism("Strip_Outer","LED strip outer",f"{yb} - Params.prof_wall",zs0,p("strip_w"))
si=prism("Strip_Inner","LED strip inner cutter",f"{yb} - Params.prof_wall - Params.strip_t",f"{zs0} - 1 mm","Params.strip_w + 2 mm")
st=d.addObject("Part::Cut","LEDStrip"); st.Base=so; st.Tool=si
part(st,"LED strip","electrical","24 V LED strip, 2700 K","part","One continuous length around all six profiles. Length is in Parameters, led_len.")
dr=d.addObject("Part::Box","Driver")
ex(dr,Length=p("driver_l"),Width=p("driver_w"),Height=p("driver_h"),Placement__Base__x="-Params.driver_l / 2",Placement__Base__y="-Params.driver_w / 2",Placement__Base__z="Params.sec_h + Params.drop + Params.canopy_t - Params.pocket_d")
part(dr,"Driver (placeholder)","electrical","24 V constant-voltage driver","placeholder","Reserved space. Exact model open: to be chosen by the electrician.")
# ---- suspension
rr="(Params.Ro - Params.sec_w / 2)"
grips=[];cables=[]
for q,phi in enumerate((90,-30,210)):
    cph,sph=round(math.cos(math.radians(phi)),9),round(math.sin(math.radians(phi)),9)
    g=d.addObject("Part::Cylinder",f"Gripper{q+1}")
    ex(g,Radius="Params.grip_d / 2",Height=p("grip_h"),Placement__Base__x=f"{rr} * {cph}",Placement__Base__y=f"{rr} * {sph}",Placement__Base__z=p("sec_h")); grips.append(g)
    c=d.addObject("Part::Cylinder",f"Cable{q+1}"); c.Placement=App.Placement(V(),App.Rotation(V(sph,-cph,0),20))
    dz="(Params.drop - Params.grip_h - Params.cable_d)"; drr=f"({rr} - Params.cable_r_top)"
    ex(c,Radius="Params.cable_d / 2",Height=f"sqrt({dz} ^ 2 + {drr} ^ 2)",Placement__Rotation__Angle=f"atan({drr} / {dz})",
       Placement__Base__x=f"{rr} * {cph}",Placement__Base__y=f"{rr} * {sph}",Placement__Base__z="Params.sec_h + Params.grip_h + Params.cable_d / 2"); cables.append(c)
for q,c in enumerate(cables): part(c,f"Suspension cable {q+1}","base","Stainless steel wire rope","part","Cut over length and trim on site.")
for q,g in enumerate(grips): part(g,f"Cable gripper {q+1}","base","Brass","part","Screws into the top of segment "+str((1,3,5)[q])+".")
f=d.addObject("Part::Cylinder","FeedCable"); f.Placement=App.Placement(V(),App.Rotation(V(1,0,0),20))
drf="(Params.Ri + Params.entry_inset - Params.feed_r_top)"
dzf="(Params.drop - Params.feed_d)"
ex(f,Radius="Params.feed_d / 2",Height=f"sqrt({dzf} ^ 2 + {drf} ^ 2)",Placement__Rotation__Angle=f"atan({drf} / {dzf})",Placement__Base__x=p("entry_x"),Placement__Base__y="Params.Ri + Params.entry_inset",Placement__Base__z="Params.sec_h + Params.feed_d / 2")
part(f,"Feed cable","electrical","2-core cable, 24 V side","part","Runs from the driver to the entry hole in segment 1.")
# ---- groups
for gname,lab,layer in(("G_Wood","Wood","wood"),("G_Electrical","Electrical","electrical"),("G_Hardware","Hardware","base")):
    g=d.addObject("App::DocumentObjectGroup",gname); g.Label=lab; g.Group=[o for o in PARTS if o.CrafterLayer==layer]
d.recompute()
# ---- checks
def check(tag):
    d.recompute(); bad=[o.Name for o in d.Objects if "Invalid" in o.State or "Touched" in o.State]
    sh=[(o.Name,o.Shape) for o in PARTS]
    val=all(x.isValid() and x.Volume>0 and len(x.Solids)==1 for _,x in sh)
    ov=[(a,b,round(x.common(y).Volume,3)) for i,(a,x) in enumerate(sh) for b,y in sh[i+1:] if x.BoundBox.intersect(y.BoundBox) and x.common(y).Volume>1e-3]
    seg=PARTS[0].Shape; bb=App.BoundBox()
    for _,x in sh[:6]: bb.add(x.BoundBox)
    ringvol=sum(x.Volume for _,x in sh[:6])
    print(tag,"| errors",bad,"| all valid single solids",val,"| overlaps",ov,"| ring box",[round(v,1) for v in(bb.XLength,bb.YLength,bb.ZLength)],"| seg1 faces",len(seg.Faces),"vol",round(seg.Volume),"| ring vol",round(ringvol),"| total height",round(max(x.BoundBox.ZMax for _,x in sh),1),"| seg_len",s.get("seg_len"),"led_len",s.get("led_len"))
    return val and not ov and not bad
ok=check("as designed")
def setp(nm,v): s.set("B%d"%([x[0] for x in P].index(nm)+2),"="+v)
setp("ring_af","900 mm"); setp("sec_h","60 mm"); setp("drop","400 mm"); ok&=check("900 / 60 / 400")
setp("ring_af","1200 mm"); setp("drop","250 mm"); ok&=check("1200 / 60 / 250")
setp("ring_af","520 mm"); setp("sec_h","40 mm"); setp("sec_w","50 mm"); setp("drop","800 mm"); ok&=check("520 / 40x50 / 800")
setp("ring_af","700 mm"); setp("sec_h","45 mm"); setp("sec_w","60 mm"); setp("drop","600 mm"); ok&=check("back to design")
# gaps: do the six segments fill the ring exactly?
Rov,Riv,h=350,290,45; hexa=lambda a: 2*math.sqrt(3)*a*a
print("ring vol expected without groove/hole",round((hexa(Rov)-hexa(Riv))*h),"groove",round((hexa(Riv+10)-hexa(Riv))*17))
print("ALL OK",ok,"parts",len(PARTS))
json.dump([dict(id=o.CrafterId,name=o.Name,label=o.Label,layer=o.CrafterLayer,material=o.CrafterMaterial,kind=o.CrafterKind,box=[round(v,1) for v in(o.Shape.BoundBox.XLength,o.Shape.BoundBox.YLength,o.Shape.BoundBox.ZLength)],vol=round(o.Shape.Volume)) for o in PARTS],open(os.path.join(OUT,"parts.json"),"w"),indent=1)
d.saveAs(os.path.join(OUT,"headless.FCStd"))
