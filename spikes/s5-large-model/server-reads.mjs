// Spike S5: the server end to end for each generated model, through its HTTP commands and reads
// only, on a running spike server (servers.sh start). For each model it creates `designs`
// designs, attaches the file to each, imports it (timed), reads the reconciliation before
// adoption, adopts every part (timed), then times each read `repeats` times.
//
//   node spikes/s5-large-model/server-reads.mjs <models folder> <out.json> <designs> <repeats> \
//        <prefix>:<model.FCStd> ...
// prefix: two to four capital letters; designs are <prefix>-001, -002, ...
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = 'http://127.0.0.1:47510';
const [, , modelsDir, outPath, designsText, repeatsText, ...specs] = process.argv;
const designs = Number(designsText);
const repeats = Number(repeatsText);

async function timed(url, init) {
  const started = performance.now();
  const response = await fetch(base + url, init);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const ms = performance.now() - started;
  if (!response.ok) throw new Error(`${url}: ${response.status} ${new TextDecoder().decode(bytes).slice(0, 400)}`);
  const type = response.headers.get('content-type') ?? '';
  return { ms, bytes: bytes.length, json: type.includes('json') ? JSON.parse(new TextDecoder().decode(bytes)) : null };
}
const post = (command, body) =>
  timed(`/api/commands/${command}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  return {
    n: sorted.length,
    min: +sorted[0].toFixed(1),
    median: +pick(0.5).toFixed(1),
    p95: +pick(0.95).toFixed(1),
    max: +sorted.at(-1).toFixed(1),
  };
};

const results = [];
for (const spec of specs) {
  const [prefix, file] = spec.split(':');
  const bytes = readFileSync(path.join(modelsDir, file));
  const perModel = { model: file, fileBytes: bytes.length, designs: [] };
  for (let d = 1; d <= designs; d += 1) {
    const code = `${prefix}-${String(d).padStart(3, '0')}`;
    const record = { code };
    await post('createDesign', { code, name: `S5 chandelier ${file}` });
    const form = new FormData();
    form.set('designCode', code);
    form.set('file', new Blob([bytes]), file);
    record.attachMs = (await timed('/api/commands/attachModel', { method: 'POST', body: form })).ms;
    const imported = await post('importModel', { designCode: code });
    record.importMs = imported.ms;
    record.importPartCount = imported.json.partCount;
    const before = await timed(`/api/designs/${code}/reconciliation`);
    record.reconciliationBeforeAdopt = { ms: before.ms, bytes: before.bytes };
    const codes = before.json.reconciliation.toAdopt.map((p) => p.code);
    const adopted = await post('adoptParts', { designCode: code, codes });
    record.adopt = { ms: adopted.ms, bytes: adopted.bytes, adopted: adopted.json.adopted.length };
    console.log(code, file, 'attach', record.attachMs.toFixed(0), 'import', record.importMs.toFixed(0),
      'adopt', adopted.ms.toFixed(0), 'ms', codes.length, 'parts');
    record.middleCode = codes[Math.floor(codes.length / 2)];
    perModel.designs.push(record);
  }
  // Reads, on the first design, after adoption: one warm-up, then `repeats` timed.
  const code = `${prefix}-001`;
  const reads = {
    design: `/api/designs/${code}`,
    designs: '/api/designs',
    parts: `/api/designs/${code}/parts`,
    partRecord: `/api/designs/${code}/parts/${perModel.designs[0].middleCode}`,
    reconciliation: `/api/designs/${code}/reconciliation`,
    cutList: `/api/designs/${code}/cut-list`,
    cutListPrint: `/api/designs/${code}/cut-list/print`,
    partsGlb: `/api/designs/${code}/parts.glb`,
  };
  perModel.reads = {};
  for (const [name, url] of Object.entries(reads)) {
    const first = await timed(url);
    const times = [];
    for (let i = 0; i < repeats; i += 1) times.push((await timed(url)).ms);
    perModel.reads[name] = { bytes: first.bytes, firstMs: +first.ms.toFixed(1), ...stats(times) };
    console.log(code, name, JSON.stringify(perModel.reads[name]));
  }
  const imports = perModel.designs.map((r) => r.importMs);
  const adopts = perModel.designs.map((r) => r.adopt.ms);
  perModel.importStats = stats(imports);
  perModel.adoptStats = stats(adopts);
  results.push(perModel);
  writeFileSync(outPath, JSON.stringify(results, null, 1));
}
