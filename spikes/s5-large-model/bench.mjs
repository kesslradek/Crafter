// Spike S5: where the time goes, measured in the same Chrome and on the same GPU as the app, with
// the app's own modules as Vite serves them (three.js, its GLTFLoader, three-mesh-bvh, and the
// app's parsePartsGlb), on a page of the running development web app. Nothing in the app is
// changed; this script builds its own scene beside it.
//
// 1. Parsing parts.glb: the app's parsePartsGlb end to end, then its steps one by one (glTF
//    parse; copy into world coordinates; edge lines at 30 degrees; BVH for picking).
// 2. Drawing: the same parts drawn the way ModelViewer draws them (one mesh and one line set per
//    part, flat colour, polygon offset) and in variants (faces only, edges only, merged into one
//    mesh and one line set per layer, the merged faces with the per-part edges), each timed as
//    gl.render plus a one-pixel readPixels (render + GPU sync, as the probe does) and as the
//    render call alone (CPU submit), over a turning camera.
//
//   node spikes/s5-large-model/bench.mjs <out.json> <base url> <dpr,dpr> <frames> <code>[=<glb file>] ...
// A code with =<file> draws that GLB (served to the page by Playwright) with the design's layers.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , outPath, baseUrl, dprText, framesText, ...specs] = process.argv;
const dprs = dprText.split(',').map(Number);
const frames = Number(framesText);
const canvasCss = { width: 1077, height: 644 }; // the model view's canvas at 1440 x 900

const inPage = async ({ code, glbUrl, dpr, frames: frameCount, canvasCss: size }) => {
  const source = await (await fetch('/src/viewer/model.ts')).text();
  const url = (re) => re.exec(source)[1];
  const THREE = await import(url(/from "([^"]*\/three\.js\?v=[^"]*)"/));
  const { GLTFLoader } = await import(url(/from "([^"]*GLTFLoader[^"]*)"/));
  const { MeshBVH } = await import(url(/from "([^"]*three-mesh-bvh\.js[^"]*)"/));
  const { parsePartsGlb } = await import('/src/viewer/model.ts');
  const bytes = await (await fetch(glbUrl)).arrayBuffer();
  const partsRead = await (await fetch(`/api/designs/${code}/parts`)).json();
  const layerOf = new Map(partsRead.parts.map((p) => [p.code, p.layerCode]));
  const out = { glbBytes: bytes.byteLength };
  const now = () => performance.now();

  // 1. Parsing.
  const whole = [];
  for (let i = 0; i < 2; i += 1) {
    const t = now();
    const r = await parsePartsGlb(bytes.slice(0));
    whole.push(now() - t);
    if (!r.ok) throw new Error(r.message);
  }
  out.parsePartsGlbMs = whole.map((v) => Math.round(v));
  const t0 = now();
  const scene = (await new GLTFLoader().parseAsync(bytes.slice(0), '')).scene;
  const t1 = now();
  scene.updateMatrixWorld(true);
  const items = [];
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) items.push(o);
  });
  const geoms = items.map((o) => {
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    g.computeBoundingBox();
    return { id: o.userData.crafter?.crafterId ?? o.name, g };
  });
  const t2 = now();
  for (const x of geoms) x.edges = new THREE.EdgesGeometry(x.g, 30);
  const t3 = now();
  for (const x of geoms) x.g.boundsTree = new MeshBVH(x.g);
  const t4 = now();
  let triangles = 0;
  let edgeSegments = 0;
  for (const x of geoms) {
    triangles += x.g.index.count / 3;
    edgeSegments += x.edges.getAttribute('position').count / 2;
  }
  out.steps = {
    gltfParseMs: Math.round(t1 - t0),
    copyToWorldMs: Math.round(t2 - t1),
    edgesMs: Math.round(t3 - t2),
    bvhMs: Math.round(t4 - t3),
    parts: geoms.length,
    triangles,
    edgeSegments,
  };

  // 2. Drawing.
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${size.width}px;height:${size.height}px;z-index:9999`;
  document.body.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(dpr);
  renderer.setSize(size.width, size.height, false);
  const gl = renderer.getContext();
  const box = new THREE.Box3();
  for (const x of geoms) box.union(x.g.boundingBox);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const camera = new THREE.PerspectiveCamera(35, size.width / size.height, radius / 100, radius * 20);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(35 / 2)) * 0.9;
  const fill = new THREE.MeshBasicMaterial({ color: 0xc8b89a, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const edge = new THREE.LineBasicMaterial({ color: 0x3a3226 });

  const merge = (list, withNormals) => {
    let vertices = 0;
    let indices = 0;
    for (const g of list) {
      vertices += g.getAttribute('position').count;
      indices += g.index ? g.index.count : 0;
    }
    const position = new Float32Array(vertices * 3);
    const normal = withNormals ? new Float32Array(vertices * 3) : null;
    const index = indices ? new Uint32Array(indices) : null;
    let v = 0;
    let k = 0;
    for (const g of list) {
      position.set(g.getAttribute('position').array, v * 3);
      if (normal) normal.set(g.getAttribute('normal').array, v * 3);
      if (index) {
        const src = g.index.array;
        for (let j = 0; j < src.length; j += 1) index[k + j] = src[j] + v;
        k += src.length;
      }
      v += g.getAttribute('position').count;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
    if (normal) merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    if (index) merged.setIndex(new THREE.BufferAttribute(index, 1));
    return merged;
  };
  const byLayer = new Map();
  for (const x of geoms) {
    const layer = layerOf.get(x.id) ?? 'unknown';
    if (!byLayer.has(layer)) byLayer.set(layer, []);
    byLayer.get(layer).push(x);
  }
  const variants = {
    asApp: () => {
      const s = new THREE.Scene();
      for (const x of geoms) {
        const m = new THREE.Mesh(x.g, fill);
        m.add(new THREE.LineSegments(x.edges, edge));
        s.add(m);
      }
      return s;
    },
    facesOnly: () => {
      const s = new THREE.Scene();
      for (const x of geoms) s.add(new THREE.Mesh(x.g, fill));
      return s;
    },
    edgesOnly: () => {
      const s = new THREE.Scene();
      for (const x of geoms) s.add(new THREE.LineSegments(x.edges, edge));
      return s;
    },
    mergedPerLayer: () => {
      const s = new THREE.Scene();
      for (const list of byLayer.values()) {
        s.add(new THREE.Mesh(merge(list.map((x) => x.g), true), fill));
        s.add(new THREE.LineSegments(merge(list.map((x) => x.edges), false), edge));
      }
      return s;
    },
    mergedFacesPartEdges: () => {
      const s = new THREE.Scene();
      for (const list of byLayer.values()) s.add(new THREE.Mesh(merge(list.map((x) => x.g), true), fill));
      for (const x of geoms) s.add(new THREE.LineSegments(x.edges, edge));
      return s;
    },
  };
  const pixel = new Uint8Array(4);
  out.draw = {};
  for (const [name, build] of Object.entries(variants)) {
    const tb = now();
    const s = build();
    const buildMs = now() - tb;
    const total = [];
    const submit = [];
    for (let i = -10; i < frameCount; i += 1) {
      const a = (i / frameCount) * Math.PI * 2;
      camera.position.set(centre.x + distance * Math.cos(a), centre.y + distance * 0.5, centre.z + distance * Math.sin(a));
      camera.lookAt(centre);
      const t = now();
      renderer.render(s, camera);
      const ts = now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (i >= 0) {
        total.push(now() - t);
        submit.push(ts - t);
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    const sum = (a) => a.reduce((p, q) => p + q, 0);
    const sorted = [...total].sort((p, q) => p - q);
    out.draw[name] = {
      buildMs: Math.round(buildMs),
      drawCalls: renderer.info.render.calls,
      meanMs: +(sum(total) / total.length).toFixed(2),
      p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
      maxMs: +sorted.at(-1).toFixed(2),
      meanSubmitMs: +(sum(submit) / submit.length).toFixed(2),
    };
    s.traverse((o) => {
      if (o.geometry && name.startsWith('merged') && !geoms.some((x) => x.g === o.geometry || x.edges === o.geometry))
        o.geometry.dispose();
    });
    renderer.renderLists.dispose();
  }
  renderer.dispose();
  canvas.remove();
  return out;
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = { browser: browser.version(), canvasCss, runs: [] };
for (const dpr of dprs) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
  for (const spec of specs) {
    const [code, file] = spec.split('=');
    const page = await context.newPage();
    let glbUrl = `/api/designs/${code}/parts.glb`;
    if (file !== undefined) {
      glbUrl = '/s5-override.glb';
      await page.route('**/s5-override.glb', (route) => route.fulfill({ path: file, contentType: 'model/gltf-binary' }));
    }
    await page.goto(`${baseUrl}/designs`);
    const r = await page.evaluate(inPage, { code, glbUrl, dpr, frames, canvasCss });
    const label = file === undefined ? code : `${code} (${file.split('/').slice(-2).join('/')})`;
    console.log(`dpr ${dpr} ${label}: ${JSON.stringify(r)}`);
    results.runs.push({ dpr, code, glb: file ?? 'server', ...r });
    writeFileSync(outPath, JSON.stringify(results, null, 1));
    await page.close();
  }
  await context.close();
}
await browser.close();
