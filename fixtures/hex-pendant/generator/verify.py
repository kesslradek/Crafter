"""Reopen hex_pendant_test.FCStd headless and check it.

Run:  CRAFTER_FIXTURE=<path to hex_pendant_test.FCStd> freecadcmd verify.py
Writes verify.log beside the file. The last line is PASS or FAIL.
Checks: 28 parts with unique CrafterId, every part one valid solid, no overlaps,
a parameter change (ring_af 700 -> 800 -> 700) recomputes cleanly, and every part
matches hex_pendant_test.parts.json (size within 0.1 mm, volume within 1 mm3).
Set CRAFTER_WRITE_MANIFEST=1 to rewrite the .parts.json from the model instead of comparing.
"""
import os, json
import FreeCAD as App
SRC=os.environ.get("CRAFTER_FIXTURE",os.path.join(os.getcwd(),"hex_pendant_test.FCStd"))
MAN=os.path.splitext(SRC)[0]+".parts.json"
out=open(os.path.join(os.path.dirname(SRC),"verify.log"),"w")
def say(*a): out.write(" ".join(str(x) for x in a)+"\n"); out.flush()
ok=True
d=App.openDocument(SRC)
parts=[o for o in d.Objects if hasattr(o,"CrafterId")]
s=d.getObject("Params")
ids={o.CrafterId for o in parts}
say("freecad",".".join(App.Version()[:3]),"| objects",len(d.Objects),"| parts",len(parts),"| unique ids",len(ids),"| expressions",sum(len(o.ExpressionEngine) for o in d.Objects))
ok&=len(parts)==28 and len(ids)==28
def state(tag):
    d.recompute(); sh=[(o.Name,o.Shape) for o in parts]
    bad=[o.Name for o in d.Objects if "Invalid" in o.State]
    ov=[(a,b) for i,(a,x) in enumerate(sh) for b,y in sh[i+1:] if x.BoundBox.intersect(y.BoundBox) and x.common(y).Volume>1e-3]
    val=all(x.isValid() and len(x.Solids)==1 for _,x in sh)
    bb=d.getObject("Segment1").Shape.BoundBox
    say(tag,"| errors",bad,"| overlaps",ov,"| valid single solids",val,"| segment 1 box",round(bb.XLength,1),round(bb.YLength,1),round(bb.ZLength,1))
    return val and not bad and not ov
cell=s.getCellFromAlias("ring_af")
ok&=state("as saved")
s.set(cell,"=800 mm"); ok&=state("ring_af 800")
s.set(cell,"=700 mm"); ok&=state("ring_af 700")
box=lambda o:[round(v,1) for v in(o.Shape.BoundBox.XLength,o.Shape.BoundBox.YLength,o.Shape.BoundBox.ZLength)]
if os.environ.get("CRAFTER_WRITE_MANIFEST")=="1":
    man=[dict(id=o.CrafterId,object=o.Name,label=o.Label,layer=o.CrafterLayer,material=o.CrafterMaterial,kind=o.CrafterKind,note=o.CrafterNote,size_mm=box(o),volume_mm3=round(o.Shape.Volume),faces=len(o.Shape.Faces)) for o in parts]
    json.dump({"file":os.path.basename(SRC),"freecad":".".join(App.Version()[:3]),"units":"mm","note":"size_mm is the axis-aligned bounding box in the assembly, not the cutting size. Segment blank: 473.4 x 60 x 45.","parameters":{a:str(s.get(a)) for a in("ring_af","sec_w","sec_h","drop","seg_len","led_len")},"parts":man},open(MAN,"w"),indent=1,ensure_ascii=False)
    say("manifest written",MAN)
elif os.path.exists(MAN):
    exp={p["id"]:p for p in json.load(open(MAN))["parts"]}; diff=[]
    for o in parts:
        e=exp.get(o.CrafterId)
        if not e: diff.append((o.CrafterId,"not in manifest")); continue
        if e["object"]!=o.Name or e["layer"]!=o.CrafterLayer or e["kind"]!=o.CrafterKind: diff.append((o.CrafterId,"record differs"))
        if any(abs(a-b)>0.1 for a,b in zip(e["size_mm"],box(o))) or abs(e["volume_mm3"]-o.Shape.Volume)>1: diff.append((o.CrafterId,"geometry differs",e["size_mm"],box(o)))
    diff+=[(i,"missing from model") for i in exp if i not in ids]
    say("manifest compare | differences",diff); ok&=not diff
else:
    say("no manifest beside the file; comparison skipped")
say("PASS" if ok else "FAIL"); out.close()
