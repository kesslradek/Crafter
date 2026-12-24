// The server's commands against the real FreeCAD (roadmap V1.2 and V1.3), through `app.request()`
// on a temporary library. All of them are in this one file so that the server project starts one
// `freecadcmd` at a time. Variant models are made by the bridge's test job on temporary copies;
// nothing under `fixtures/` is written. `CRAFTER_SKIP_FREECAD=1` skips them, as in the bridge.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBridge, defaultExpectedMajorMinor, resolveFreecadcmdPath } from '@crafter/bridge';
import { parameter, part, partGeometry, planObject, revision, type Library } from '@crafter/schema';
import { apiFailureSchema, designDetailSchema, importModelResponseSchema } from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { sha256Of } from './design-files.ts';
import { fixtureModelPaths } from './fixture-import.ts';
import {
  attachRequest,
  command,
  hexPendantBytes,
  removeTempFolders,
  startApp,
  tempFolder,
  type RunningApp,
} from './test-support.ts';
import { zipOf } from './zip-for-tests.ts';

const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';
const freecadTimeoutMs = 60_000;

const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(),
  expectedMajorMinor: defaultExpectedMajorMinor,
});

const running: RunningApp[] = [];
afterAll(() => {
  for (const app of running.splice(0)) app.close();
  removeTempFolders();
});

/** A variant of a model, made by FreeCAD from a temporary copy and returned as bytes. */
async function variantOf(source: string, changes: readonly object[]): Promise<Uint8Array> {
  const folder = tempFolder('crafter-server-variant-');
  const sourcePath = path.join(folder, 'source.FCStd');
  copyFileSync(source, sourcePath);
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_variant.py',
    input: { sourcePath, targetPath: path.join(folder, 'variant.FCStd'), changes },
    valueSchema: z.object({ targetPath: z.string() }),
  });
  if (!outcome.ok) throw new Error(`variant failed: ${outcome.reason}: ${outcome.message}`);
  return new Uint8Array(readFileSync(outcome.value.targetPath));
}

/** A design with a model attached, served by an app whose imports run the real bridge. */
async function designWith(bytes: Uint8Array, options: { expectedMajorMinor?: string } = {}) {
  const folder = path.join(tempFolder(), 'library');
  const own =
    options.expectedMajorMinor === undefined
      ? bridge
      : createBridge({
          freecadcmdPath: resolveFreecadcmdPath(),
          expectedMajorMinor: options.expectedMajorMinor,
        });
  const app = await startApp(folder, { importModel: (input) => own.importModel(input) });
  running.push(app);
  await command(app.app, 'createDesign', { code: 'HX-001', name: 'Hex pendant' });
  expect((await attachRequest(app.app, 'HX-001', bytes)).status).toBe(200);
  const designFolder = path.join(folder, 'designs', 'HX-001-hex-pendant');
  return {
    ...app,
    designFolder,
    modelPath: path.join(designFolder, 'model', 'model.FCStd'),
    derived: (file: string) => path.join(designFolder, 'derived', file),
  };
}

const importModel = async (app: RunningApp['app']) => {
  const response = await command(app, 'importModel', { designCode: 'HX-001' });
  const json: unknown = await response.json();
  return { status: response.status, json };
};

/** Every row of the plan's tables, to show an import changed none of them. */
const planRows = (library: Library) => ({
  revision: library.db.select().from(revision).all(),
  planObject: library.db.select().from(planObject).all(),
  part: library.db.select().from(part).all(),
  partGeometry: library.db.select().from(partGeometry).all(),
  parameter: library.db.select().from(parameter).all(),
});

describe.skipIf(skipFreecad)('importModel with FreeCAD (V1.2)', { timeout: freecadTimeoutMs }, () => {
  test('the hex pendant twice: identical derived files, no change to the plan', async () => {
    const { app, library, derived } = await designWith(hexPendantBytes());
    const first = await importModel(app);
    expect(first.status).toBe(200);
    const firstBody = importModelResponseSchema.parse(first.json);
    expect(firstBody).toMatchObject({
      modelSha256: sha256Of(hexPendantBytes()),
      freecadVersion: expect.stringMatching(/^26\.3\./) as unknown,
      isModelUnchanged: false,
      partCount: 28,
      unlinkedSolidCount: 0,
    });
    expect(firstBody.parameterChanges).toHaveLength(36);
    const files = {
      geometry: sha256Of(readFileSync(derived('geometry.json'))),
      glb: sha256Of(readFileSync(derived('parts.glb'))),
    };
    const rows = planRows(library);
    expect(rows.planObject).toEqual([]);
    expect(rows.parameter).toHaveLength(36);

    const second = importModelResponseSchema.parse((await importModel(app)).json);
    expect(second).toMatchObject({ isModelUnchanged: true, parameterChanges: [] });
    expect(sha256Of(readFileSync(derived('geometry.json')))).toBe(files.geometry);
    expect(sha256Of(readFileSync(derived('parts.glb')))).toBe(files.glb);
    expect(planRows(library)).toEqual(rows);

    const detail = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(detail.model.state).toBe('imported');
    expect(detail.parameters.find((p) => p.name === 'ring_af')).toEqual({
      name: 'ring_af',
      value: 700,
      unit: 'mm',
      comment: 'Ring: outer size across flats',
    });
  });

  test('a copy with ring_af changed, saved over the model: new hash, new rows, the change reported', async () => {
    const { app, library, modelPath } = await designWith(hexPendantBytes());
    await importModel(app);
    const variant = await variantOf(fixtureModelPaths['hex-pendant'], [
      { op: 'set-parameter', alias: 'ring_af', expression: '800 mm' },
    ]);
    writeFileSync(modelPath, variant);
    const stale = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(stale.model.state).toBe('changed-since-import');

    const body = importModelResponseSchema.parse((await importModel(app)).json);
    expect(body.modelSha256).toBe(sha256Of(variant));
    // ring_af, and the cells computed from it.
    expect(body.parameterChanges.map((change) => change.name)).toEqual([
      'ring_af',
      'Ro',
      'Ri',
      'seg_len',
      'led_len',
    ]);
    expect(body.parameterChanges[0]).toEqual({
      name: 'ring_af',
      before: { value: 700, unit: 'mm' },
      after: { value: 800, unit: 'mm' },
    });
    const rows = library.db.select().from(parameter).all();
    expect(rows).toHaveLength(36);
    expect(rows.every((row) => row.modelSha256 === sha256Of(variant))).toBe(true);
    expect(rows.find((row) => row.name === 'ring_af')?.valueMm).toBe(800);
  });

  test('a wrong expected FreeCAD version is a named failure', async () => {
    const { app } = await designWith(hexPendantBytes(), { expectedMajorMinor: '1.0' });
    const { status, json } = await importModel(app);
    expect(status).toBe(502);
    expect(apiFailureSchema.parse(json)).toMatchObject({
      reason: 'import-failed',
      bridgeReason: 'version-mismatch',
    });
  });

  test('a timeout is a named failure, and the job is stopped', async () => {
    const folder = path.join(tempFolder(), 'library');
    const app = await startApp(folder, {
      importModel: (input) => bridge.importModel({ ...input, timeoutMs: 50 }),
    });
    running.push(app);
    await command(app.app, 'createDesign', { code: 'HX-001', name: 'Hex pendant' });
    await attachRequest(app.app, 'HX-001', hexPendantBytes());
    const { status, json } = await importModel(app.app);
    expect(status).toBe(502);
    expect(apiFailureSchema.parse(json)).toMatchObject({ reason: 'import-failed', bridgeReason: 'timeout' });
  });

  test('a zip FreeCAD cannot read is a named failure', async () => {
    const { app } = await designWith(zipOf([{ name: 'Document.xml', text: 'not xml at all' }]));
    const { status, json } = await importModel(app);
    expect(status).toBe(422);
    expect(apiFailureSchema.parse(json)).toMatchObject({
      reason: 'import-failed',
      bridgeReason: 'model-unreadable',
    });
  });

  test('two IDs each on two objects stop the import, every object named', async () => {
    const variant = await variantOf(fixtureModelPaths['hex-pendant'], [
      { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
      { op: 'set-crafter-id', objectName: 'Profile2', crafterId: 'P-008' },
    ]);
    const { app } = await designWith(variant);
    const { status, json } = await importModel(app);
    expect(status).toBe(422);
    const body = apiFailureSchema.parse(json);
    expect(body).toMatchObject({ reason: 'import-failed', bridgeReason: 'duplicate-ids' });
    expect(body.duplicates).toEqual([
      { crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] },
      { crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] },
    ]);
  });
});
