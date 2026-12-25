// Spike S5: print the result tables from the JSON files the measurement scripts wrote.
//   node spikes/s5-large-model/report.mjs <scratch folder>
// Each cell is "median (min to max)" over the runs named in the table's heading.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const S = process.argv[2];
const read = (name) => (existsSync(path.join(S, name)) ? JSON.parse(readFileSync(path.join(S, name), 'utf8')) : null);
const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const fmt = (x, d = 0) => (x === null || x === undefined || Number.isNaN(x) ? '–' : Number(x).toFixed(d));
const spread = (values, d = 0) => {
  const v = values.filter((x) => typeof x === 'number' && !Number.isNaN(x));
  if (v.length === 0) return '–';
  if (v.length === 1) return fmt(v[0], d);
  return `${fmt(median(v), d)} (${fmt(Math.min(...v), d)} to ${fmt(Math.max(...v), d)})`;
};
const table = (title, head, rows) => {
  console.log(`\n${title}\n`);
  console.log(`| ${head.join(' | ')} |`);
  console.log(`| ${head.map(() => '---').join(' | ')} |`);
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
};
const models = [
  ['HX-001', 'hex_pendant_test', 28],
  ['WS-001', 'wave_shelf_test', 79],
  ['SA-001', 's5_chandelier_254', 254],
  ['SB-001', 's5_chandelier_614', 614],
  ['SC-001', 's5_chandelier_2006', 2006],
];

// Bridge and server.
const server = read('server-reads.json') ?? [];
const rows = [];
for (const [code, file, n] of models) {
  const bridge = read(`bridge-${file}.json`)?.filter((r) => r.ok) ?? [];
  const s = server.find((m) => m.model === `${file}.FCStd`);
  const t = (k) => bridge.map((r) => r.timingsMs[k] / 1000);
  rows.push([
    `${code} (${n})`,
    fmt(bridge[0]?.glb.triangleCount),
    fmt((bridge[0]?.partsGlbBytes ?? NaN) / 1e6, 1),
    fmt((bridge[0]?.geometryJsonBytes ?? NaN) / 1e6, 2),
    spread(t('open'), 1),
    spread(t('read'), 1),
    spread(t('mesh'), 1),
    spread(bridge.map((r) => r.wallMs / 1000), 1),
    s ? spread(s.designs.map((d) => d.importMs / 1000), 1) : '–',
    s ? spread(s.designs.map((d) => d.adopt.ms)) : '–',
    bridge[0]?.findingCount ?? '–',
  ]);
}
table(
  'Import (bridge run directly, and importModel through the server, 3 runs each); seconds unless marked',
  ['Model (parts)', 'Triangles', 'parts.glb MB', 'geometry.json MB', 'Open', 'Read', 'Mesh', 'Bridge job', 'importModel', 'adoptParts ms', 'Findings'],
  rows,
);
const readNames = ['parts', 'reconciliation', 'cutList', 'cutListPrint', 'partRecord', 'partsGlb'];
table(
  'Server reads after adoption, ms: median (min to max) of 10, and size',
  ['Model', ...readNames],
  models.map(([code, file, n]) => {
    const s = server.find((m) => m.model === `${file}.FCStd`);
    return [`${code} (${n})`, ...readNames.map((k) => (s ? `${fmt(s.reads[k].median, 1)} (${fmt(s.reads[k].min, 1)} to ${fmt(s.reads[k].max, 1)}); ${fmt(s.reads[k].bytes / 1000)} kB` : '–'))];
  }),
);

// Browser.
const viewRows = (data, label) => {
  if (data === null) return;
  const views = data.runs.filter((r) => r.load !== undefined && r.pages === undefined);
  const keys = [...new Set(views.map((r) => `${r.code}|${r.dpr}`))];
  const pick = (runs, f) => runs.map(f).filter((x) => typeof x === 'number');
  const out = [];
  const out2 = [];
  for (const key of keys) {
    const [code, dpr] = key.split('|');
    const runs = views.filter((r) => r.code === code && String(r.dpr) === dpr);
    const name = `${code} (${runs[0].parts}) dpr ${dpr}`;
    out.push([
      name,
      spread(pick(runs, (r) => r.load.drawnMs)),
      spread(pick(runs, (r) => r.load.rowsMs)),
      spread(pick(runs, (r) => r.load.longestTaskMs)),
      spread(pick(runs, (r) => r.orbitRest?.meanRenderMs), 1),
      spread(pick(runs, (r) => r.orbitRest?.p95RenderMs), 1),
      fmt(Math.max(...pick(runs, (r) => r.orbitRest?.maxRenderMs)), 1),
      spread(pick(runs, (r) => r.orbitRest?.meanIntervalMs), 1),
      spread(pick(runs, (r) => r.orbitSelected?.meanRenderMs), 1),
      spread(pick(runs, (r) => r.orbitLayerHidden?.meanRenderMs), 1),
      fmt(runs[0].orbitRest?.drawCallsPerFrame),
      spread(pick(runs, (r) => r.memory.jsHeapUsedMb)),
      spread(pick(runs, (r) => r.memory.rendererMb)),
      spread(pick(runs, (r) => r.memory.gpuMb)),
    ]);
    const picks = runs.flatMap((r) => (r.picks ?? []).filter((p) => p.visible).map((p) => p.fromClickMs));
    const picksHidden = runs.flatMap((r) => (r.pickLayerHidden ?? []).filter((p) => p.visible).map((p) => p.fromClickMs));
    const finds = runs.map((r) => Math.max(...(r.find ?? []).map((f) => f.paintedMs)));
    const firstKey = runs.map((r) => r.find?.[0]?.paintedMs);
    out2.push([
      name,
      spread(pick(runs, (r) => r.selectFromList?.paintedMs)),
      spread(pick(runs, (r) => r.selectFromList?.panelMs)),
      `${spread(picks)} [${picks.length}]`,
      spread(pick(runs, (r) => r.hideLayer?.paintedMs)),
      spread(pick(runs, (r) => r.selectFromListLayerHidden?.paintedMs)),
      `${spread(picksHidden)} [${picksHidden.length}]`,
      spread(firstKey),
      spread(finds),
      spread(pick(runs, (r) => r.scroll?.frameInterval?.p95), 1),
      fmt(Math.max(...pick(runs, (r) => r.scroll?.frameInterval?.max)), 1),
      spread(pick(runs, (r) => r.memory.domNodes)),
    ]);
  }
  table(
    `${label}: loading and turning; median (min to max) over ${views.length / keys.length} loads; frame times are render + GPU sync`,
    ['Design, ratio', 'Drawn ms', 'List ms', 'Longest task ms', 'Orbit mean', 'Orbit p95', 'Orbit worst', 'Frame interval', 'Orbit, selected', 'Orbit, layer hidden', 'Draw calls', 'JS heap MB', 'Renderer RSS MB', 'GPU RSS MB'],
    out,
  );
  table(
    `${label}: responses, ms from the click or keystroke to the painted frame; [n] counts clicks`,
    ['Design, ratio', 'Select from list: viewer', 'Select: panel', 'Pick by click', 'Hide a layer', 'Select, layer hidden', 'Pick, layer hidden', 'Find: 1st key', 'Find: worst key', 'Scroll p95 frame', 'Scroll worst', 'DOM nodes'],
    out2,
  );
  const pages = data.runs.filter((r) => r.pages !== undefined);
  if (pages.length) {
    const codes = [...new Set(pages.map((r) => r.code))];
    table(
      `${label}: other pages, ms from navigation to usable, and the longest main-thread task`,
      ['Design', 'Reconcile', 'Reconcile longest task', 'Cut list', 'Cut list longest task', 'Print', 'Print longest task', 'Sheets'],
      codes.map((c) => {
        const r = pages.filter((p) => p.code === c);
        return [
          `${c} (${r[0].parts})`,
          spread(r.map((p) => p.reconcile.usableMs)),
          spread(r.map((p) => p.reconcile.longestTaskMs)),
          spread(r.map((p) => p.cutList.usableMs)),
          spread(r.map((p) => p.cutList.longestTaskMs)),
          spread(r.map((p) => p.print.usableMs)),
          spread(r.map((p) => p.print.longestTaskMs)),
          r[0].print.sheets,
        ];
      }),
    );
  }
};
viewRows(read('browser-dev.json'), 'Development build, GLB from the server');
viewRows(read('browser-coarse.json'), 'Development build, GLB at 0.5 rad angular deflection');
viewRows(read('browser-prod.json'), 'Production build');

const bench = read('bench.json');
if (bench !== null) {
  table(
    'Breakdown of parsePartsGlb (one run each after two whole runs), ms',
    ['Design, GLB, ratio', 'parsePartsGlb (2 runs)', 'glTF parse', 'To world', 'Edges', 'BVH', 'Triangles', 'Edge segments'],
    bench.runs.map((r) => [
      `${r.code}, ${r.glb === 'server' ? 'server' : r.glb.split('/').slice(-2, -1)[0]}, ${r.dpr}`,
      r.parsePartsGlbMs.join(', '),
      r.steps.gltfParseMs,
      r.steps.copyToWorldMs,
      r.steps.edgesMs,
      r.steps.bvhMs,
      r.steps.triangles,
      r.steps.edgeSegments,
    ]),
  );
  const variants = Object.keys(bench.runs[0].draw);
  table(
    'Drawing variants, ms per frame: mean / p95 (render + GPU sync), and [CPU submit mean], draw calls',
    ['Design, GLB, ratio', ...variants],
    bench.runs.map((r) => [
      `${r.code}, ${r.glb === 'server' ? 'server' : r.glb.split('/').slice(-2, -1)[0]}, ${r.dpr}`,
      ...variants.map((v) => `${r.draw[v].meanMs} / ${r.draw[v].p95Ms} [${r.draw[v].meanSubmitMs}], ${r.draw[v].drawCalls}`),
    ]),
  );
}
for (const name of ['profile-SA.json', 'profile-SC.json']) {
  const p = read(name);
  if (p === null) continue;
  console.log(`\nCPU profile ${p.code} (${p.parts} parts), self time ms by bucket\n`);
  for (const k of ['load', 'selectFromList', 'findKeystroke', 'hideLayer'])
    console.log(`- ${k} (${p[k].wallMs} ms wall): ${JSON.stringify(p[k].buckets)}\n  top: ${JSON.stringify(p[k].topFunctions)}`);
}
