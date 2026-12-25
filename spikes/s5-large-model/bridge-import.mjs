// Spike S5: the bridge's own `import` job on each generated model, run directly through
// `@crafter/bridge` (no server), to read the job's internal timings and the GLB summary that the
// server does not pass on. Read-only use of packages/bridge; nothing there is changed.
//
//   node spikes/s5-large-model/bridge-import.mjs <models folder> <scratch folder> <runs> <model.FCStd>...
//
// Writes <scratch>/bridge-<model>.json with one record per run.
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBridge, resolveFreecadcmdPath } from '../../packages/bridge/src/index.ts';

const [, , modelsDir, scratch, runsText, ...models] = process.argv;
const runs = Number(runsText);
const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath(undefined), defaultTimeoutMs: 900_000 });

for (const model of models) {
  const records = [];
  for (let i = 0; i < runs; i += 1) {
    const outputDir = path.join(scratch, 'bridge-out', `${path.basename(model, '.FCStd')}-${i}`);
    rmSync(outputDir, { recursive: true, force: true });
    mkdirSync(outputDir, { recursive: true });
    const started = performance.now();
    const outcome = await bridge.importModel({ modelPath: path.join(modelsDir, model), outputDir, timeoutMs: 900_000 });
    const wallMs = performance.now() - started;
    if (!outcome.ok) {
      console.log(model, 'run', i, 'FAILED', JSON.stringify(outcome).slice(0, 600));
      records.push({ ok: false, wallMs, outcome });
      continue;
    }
    const record = {
      ok: true,
      wallMs: Math.round(wallMs),
      processWallMs: outcome.diagnostics.wallMs,
      timingsMs: outcome.summary.timingsMs,
      glb: outcome.summary.glb,
      partCount: outcome.summary.partCount,
      unlinkedCount: outcome.summary.unlinkedCount,
      unsupportedCount: outcome.summary.unsupportedCount,
      findingCount: outcome.summary.findingCount,
      geometryJsonBytes: statSync(path.join(outputDir, 'geometry.json')).size,
      partsGlbBytes: statSync(path.join(outputDir, 'parts.glb')).size,
    };
    console.log(model, 'run', i, JSON.stringify(record));
    records.push(record);
    if (i > 0) rmSync(outputDir, { recursive: true, force: true });
  }
  writeFileSync(path.join(scratch, `bridge-${path.basename(model, '.FCStd')}.json`), JSON.stringify(records, null, 1));
}
