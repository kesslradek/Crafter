// The reference fixtures as designs of a temporary library (`demo-designs.ts`): each taken through
// createDesign, attachModel, importModel and adoptParts by `app.request()`, with real FreeCAD
// imports. Nothing under `fixtures/` is written; the last test checks that.
// `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD tests.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge, defaultExpectedMajorMinor, resolveFreecadcmdPath } from '@crafter/bridge';
import {
  cutListResponseSchema,
  designListSchema,
  designPartsResponseSchema,
  reconciliationResponseSchema,
} from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { addDemoDesigns, demoDesigns, describeDemoOutcome, type DemoDesignOutcome } from './demo-designs.ts';
import { sha256Of } from './design-files.ts';
import type { ImportModel } from './model-import.ts';
import { removeTempFolders, startApp, tempFolder, type RunningApp } from './test-support.ts';

const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';
const freecadTimeoutMs = 180_000;

const fixturesFolder = fileURLToPath(new URL('../../../fixtures/', import.meta.url));

function fixtureHashes(): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of readdirSync(fixturesFolder, { recursive: true }).map(String).sort()) {
    try {
      hashes[name] = sha256Of(readFileSync(path.join(fixturesFolder, name)));
    } catch {
      // a folder
    }
  }
  return hashes;
}
const fixturesBefore = fixtureHashes();

const running: RunningApp[] = [];
afterAll(() => {
  for (const app of running.splice(0)) app.close();
  removeTempFolders();
});

/** How many parts a fixture's own expected-result file lists. The hex pendant's manifest has another shape. */
function expectedPartCount(modelPath: string): number {
  if (modelPath.endsWith('hex_pendant_test.FCStd')) {
    const manifest = z
      .object({ parts: z.array(z.unknown()) })
      .parse(JSON.parse(readFileSync(modelPath.replace(/\.FCStd$/, '.parts.json'), 'utf8')));
    return manifest.parts.length;
  }
  const expected = z
    .object({ parts: z.array(z.unknown()), unlinkedSolids: z.array(z.unknown()) })
    .parse(JSON.parse(readFileSync(modelPath.replace(/\.FCStd$/, '.expected.json'), 'utf8')));
  expect(expected.unlinkedSolids, modelPath).toEqual([]);
  return expected.parts.length;
}

test('the demo designs are the five fixtures that carry part IDs, each with its own code', () => {
  expect(demoDesigns.map((d) => [d.code, path.basename(d.modelPath)])).toEqual([
    ['HX-001', 'hex_pendant_test.FCStd'],
    ['TW-001', 'twist_floor_lamp_test.FCStd'],
    ['AR-001', 'arc_floor_lamp_test.FCStd'],
    ['WS-001', 'wave_shelf_test.FCStd'],
    ['SQ-001', 'square_beam_pendant_test.FCStd'],
  ]);
  for (const design of demoDesigns) {
    expect(path.relative(fixturesFolder, design.modelPath).startsWith('..'), design.modelPath).toBe(false);
  }
});

test('a design that cannot be added is an outcome that names the step, and the next one is still added', async () => {
  // The stand-in import fails like a bug in the bridge would: the route answers `internal`.
  const app = await startApp(tempFolder());
  running.push(app);
  const hexPendant = demoDesigns[0]?.modelPath ?? '';
  const outcomes = await addDemoDesigns(app.app, {
    designs: [
      { code: 'lower-1', name: 'Bad code', intendedUse: '', modelPath: hexPendant },
      { code: 'NO-001', name: 'No file', intendedUse: '', modelPath: '/nowhere/model.FCStd' },
      { code: 'OK-001', name: 'Import fails', intendedUse: '', modelPath: hexPendant },
      { code: 'OK-001', name: 'Code taken', intendedUse: '', modelPath: hexPendant },
    ],
  });
  expect(outcomes.map((o) => (o.ok ? 'ok' : [o.code, o.step, o.reason]))).toEqual([
    ['lower-1', 'createDesign', 'invalid-request'],
    ['NO-001', 'readFixture', 'fixture-unreadable'],
    ['OK-001', 'importModel', 'internal'],
    ['OK-001', 'createDesign', 'design-code-taken'],
  ]);
  expect(describeDemoOutcome(outcomes[1] as DemoDesignOutcome)).toContain('stopped at readFixture');
  // A fixture that cannot be read leaves no empty design behind.
  const list = designListSchema.parse(await (await app.app.request('/api/designs')).json());
  expect(list.designs.map((d) => [d.code, d.hasModel])).toEqual([['OK-001', true]]);
});

describe.skipIf(skipFreecad)('the demo designs with FreeCAD', { timeout: freecadTimeoutMs }, () => {
  const bridge = createBridge({
    freecadcmdPath: resolveFreecadcmdPath(),
    expectedMajorMinor: defaultExpectedMajorMinor,
    logDir: tempFolder('crafter-demo-logs-'),
  });
  const realImport: ImportModel = (input) => bridge.importModel(input);

  test('every fixture is created, attached, imported and adopted, and leaves nothing to settle', async () => {
    const app = await startApp(tempFolder(), { importModel: realImport });
    running.push(app);
    const seen: string[] = [];
    const outcomes = await addDemoDesigns(app.app, {
      onOutcome: (outcome) => seen.push(describeDemoOutcome(outcome)),
    });
    expect(outcomes.filter((o) => !o.ok)).toEqual([]);
    expect(seen).toHaveLength(demoDesigns.length);

    const list = designListSchema.parse(await (await app.app.request('/api/designs')).json());
    expect(list.designs.map((d) => d.code).sort()).toEqual(demoDesigns.map((d) => d.code).sort());

    for (const [index, design] of demoDesigns.entries()) {
      const outcome = outcomes[index];
      if (outcome === undefined || !outcome.ok) throw new Error(`${design.code} was not added`);
      const partCount = expectedPartCount(design.modelPath);
      expect(outcome.partCount, design.code).toBe(partCount);
      expect(outcome.unlinkedSolidCount, design.code).toBe(0);

      const read = reconciliationResponseSchema.parse(
        await (await app.app.request(`/api/designs/${design.code}/reconciliation`)).json(),
      );
      expect(read.modelState, design.code).toBe('imported');
      if (read.reconciliation.status !== 'reconciled') throw new Error(`${design.code}: the import stopped`);
      expect(read.reconciliation.counts, design.code).toMatchObject({
        unchanged: partCount,
        shapeChanged: 0,
        moved: 0,
        toAdopt: 0,
        unlinked: 0,
        missing: 0,
      });
      // The fixtures follow guidelines 7.1: the "check my model" list is empty.
      expect(read.modelCheck, design.code).toEqual({ unsupportedObjects: [], conventionFindings: [] });

      const parts = designPartsResponseSchema.parse(
        await (await app.app.request(`/api/designs/${design.code}/parts`)).json(),
      );
      expect(parts.parts, design.code).toHaveLength(partCount);
      expect(
        parts.parts.every((part) => part.hasMesh && part.modelState === 'unchanged'),
        design.code,
      ).toBe(true);
      expect(parts.unlinkedSolids, design.code).toEqual([]);

      const glb = await app.app.request(`/api/designs/${design.code}/parts.glb`);
      expect(glb.status, design.code).toBe(200);
      expect((await glb.arrayBuffer()).byteLength, design.code).toBeGreaterThan(1000);

      // The cut list computes for every design: each part is either in a row or listed as not on it.
      const cutList = cutListResponseSchema.parse(
        await (await app.app.request(`/api/designs/${design.code}/cut-list`)).json(),
      ).cutList;
      expect(cutList.counts.partCount, design.code).toBe(partCount);
      expect(cutList.counts.onListPartCount + cutList.counts.notOnListPartCount, design.code).toBe(partCount);
      expect(cutList.notOnList, design.code).toHaveLength(cutList.counts.notOnListPartCount);
    }
  });

  test('no file under fixtures/ changed', () => {
    expect(fixtureHashes()).toEqual(fixturesBefore);
  });
});
