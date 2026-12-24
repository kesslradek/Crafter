import * as T from 'three'; import {unzipSync,strFromU8} from 'fflate';
window.run=async(b64)=>{
 const occt=await occtimportjs({locateFile:f=>f});
 const z=unzipSync(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)));
 const x=new DOMParser().parseFromString(strFromU8(z['Document.xml']),'text/xml');
 const sc=new T.Scene();sc.background=new T.Color('#1d1b19');const out=[];
 for(const o of x.querySelectorAll('ObjectData > Object')){
  const f=o.querySelector('Property[name="Shape"] Part')?.getAttribute('file');if(!f)continue;
  const label=o.querySelector('Property[name="Label"] String').getAttribute('value');
  const g=n=>{const p=o.querySelector(`Property[name="${n}"] Float`);return p?+(+p.getAttribute('value')).toFixed(1):null};
  const r=occt.ReadBrepFile(z[f],{linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:.5,angularDeflection:.2});
  let tris=0;for(const m of r.meshes){const q=new T.BufferGeometry();q.setAttribute('position',new T.Float32BufferAttribute(m.attributes.position.array,3));q.setIndex(m.index.array);q.computeVertexNormals();tris+=m.index.array.length/3;
   const globe=/globe/i.test(label);
   const me=new T.Mesh(q.toNonIndexed(),new T.MeshStandardMaterial(globe?{color:'#fff1d6',emissive:'#ffcf8a',emissiveIntensity:.8}:{color:/base/i.test(label)?'#7d7d80':'#b98a55',roughness:.7}));if(!globe)me.geometry.computeVertexNormals();else me.geometry=q;sc.add(me)}
  out.push([label,g('Length'),g('Width'),g('Height'),g('Radius'),r.success,tris]);}
 const c=new T.PerspectiveCamera(30,.7,10,20000);c.up.set(0,0,1);c.position.set(2300,-2700,1700);c.lookAt(0,0,830);
 sc.add(new T.HemisphereLight('#fff','#443',1.6));const l=new T.DirectionalLight('#fff',2.5);l.position.set(1500,-600,2500);sc.add(l);const p=new T.PointLight('#ffc070',3e5,0);p.position.set(0,0,1566);
 sc.add(p);const w=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});w.setSize(700,1000);document.body.style.margin=0;document.body.append(w.domElement);w.render(sc,c);return out}
