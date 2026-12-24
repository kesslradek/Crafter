// The server's commands against the real FreeCAD (roadmap V1.2 and V1.3), through `app.request()`
// on a temporary library. All of them are in this one file so that the server project starts one
// `freecadcmd` at a time. Variant models are made by the bridge's test job on temporary copies;
// nothing under `fixtures/` is written. `CRAFTER_SKIP_FREECAD=1` skips them, as in the bridge.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBridge,
  defaultExpectedMajorMinor,
  geometrySchema,
  resolveFreecadcmdPath,
} from '@crafter/bridge';
import {
  allocateCode,
  fixedLayers,
  parameter,
  part,
  partGeometry,
  planObject,
  revision,
  type Library,
} from '@crafter/schema';
import {
  adoptPartsResponseSchema,
  apiFailureSchema,
  designDetailSchema,
  importModelResponseSchema,
  reconciliationResponseSchema,
} from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { sha256Of } from './design-files.ts';
import { findDesign } from './designs.ts';
import { partGeometryValues } from './part-geometry.ts';
import { insertPart } from './reconcile.ts';
import { fixtureModelPaths } from './fixture-import.ts';

const pinwheelPath = fileURLToPath(
  new URL('../../../fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd', import.meta.url),
);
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

// Failed jobs keep their log; it goes to a folder of this file's, removed at the end, never to
// the system temporary folder.
const logDir = tempFolder('crafter-server-logs-');
const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(),
  expectedMajorMinor: defaultExpectedMajorMinor,
  logDir,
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
          logDir,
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

const hexIds = Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`);

const reconciliationOf = async (app: RunningApp['app'], code = 'HX-001') => {
  const response = await app.request(`/api/designs/${code}/reconciliation`);
  expect(response.status).toBe(200);
  return reconciliationResponseSchema.parse(await response.json()).reconciliation;
};

function reconciled(result: Awaited<ReturnType<typeof reconciliationOf>>) {
  if (result.status !== 'reconciled') throw new Error(`stopped on ${JSON.stringify(result.duplicateIds)}`);
  return result;
}

describe.skipIf(skipFreecad)('reconciliation with FreeCAD (V1.3)', { timeout: freecadTimeoutMs }, () => {
  test('the hex pendant against an empty plan: 28 to adopt and nothing else; adopted, 28 unchanged', async () => {
    const { app, library } = await designWith(hexPendantBytes());
    await importModel(app);
    const first = reconciled(await reconciliationOf(app));
    expect(first.counts).toEqual({
      unchanged: 0,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 28,
      unlinked: 0,
      missing: 0,
      identicalGroups: 5,
    });
    expect(first.toAdopt.map((p) => p.code)).toEqual(hexIds);
    expect(first.toAdopt[0]).toMatchObject({
      objectName: 'Segment1',
      label: 'Ring segment 1',
      hints: { layer: 'wood', material: 'Oak, European', kind: 'part' },
    });
    expect(first.identicalGroups.map((g) => g.codes)).toEqual([
      ['P-002', 'P-003', 'P-004', 'P-005', 'P-006'],
      ['P-008', 'P-009', 'P-010', 'P-011', 'P-012', 'P-013'],
      ['P-014', 'P-015', 'P-016', 'P-017', 'P-018', 'P-019'],
      ['P-022', 'P-023', 'P-024'],
      ['P-025', 'P-026', 'P-027'],
    ]);

    const adopted = adoptPartsResponseSchema.parse(
      await (await command(app, 'adoptParts', { designCode: 'HX-001', codes: hexIds })).json(),
    );
    expect(adopted.adopted.map((p) => p.code)).toEqual(hexIds);
    expect(new Set(adopted.adopted.map((p) => p.layerCode))).toEqual(new Set(['wood', 'electrical', 'base']));
    expect(adopted.adopted.filter((p) => p.materialCode === 'oak').map((p) => p.code)).toEqual([
      'P-001',
      'P-002',
      'P-003',
      'P-004',
      'P-005',
      'P-006',
      'P-007',
    ]);
    // The fixture's kind hints are "part" and "placeholder", which map to made and bought (D15).
    expect(adopted.unmapped.filter((u) => u.field === 'kind')).toEqual([]);
    expect(adopted.adopted.filter((a) => a.kind === 'bought').map((a) => a.code)).toEqual(['P-021']);
    expect(adopted.unmapped.filter((u) => u.field === 'layer')).toEqual([]);

    const second = reconciled(await reconciliationOf(app));
    expect(second.counts).toMatchObject({
      unchanged: 28,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 0,
      unlinked: 0,
      missing: 0,
    });
    expect(second.unchanged.map((p) => p.code)).toEqual(hexIds);
    const row = findDesign(library.db, 'HX-001');
    expect(allocateCode(library.db, row?.id ?? '', 'part')).toBe('P-029');
  });

  test('ring_af changed: the six ring segments reshaped with before and after sizes, the parts that only moved moved', async () => {
    const { app, modelPath } = await designWith(hexPendantBytes());
    await importModel(app);
    await command(app, 'adoptParts', { designCode: 'HX-001', codes: hexIds });
    writeFileSync(
      modelPath,
      await variantOf(fixtureModelPaths['hex-pendant'], [
        { op: 'set-parameter', alias: 'ring_af', expression: '800 mm' },
      ]),
    );
    expect((await importModel(app)).status).toBe(200);
    const result = reconciled(await reconciliationOf(app));
    // Measured on 24 December 2026: everything sized from the ring grows; the grippers ride on it.
    expect(result.counts).toEqual({
      unchanged: 2,
      shapeChanged: 23,
      moved: 3,
      toAdopt: 0,
      unlinked: 0,
      missing: 0,
      identicalGroups: 5,
    });
    const segments = result.shapeChanged.filter((p) =>
      ['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006'].includes(p.code),
    );
    expect(segments).toHaveLength(6);
    for (const segment of segments) {
      expect(segment.before?.sizesMm[0]).toBeCloseTo(45, 3);
      expect(segment.before?.sizesMm[1]).toBeCloseTo(60, 3);
      expect(segment.before?.sizesMm[2]).toBeCloseTo(473.427, 3);
      expect(segment.after?.sizesMm[2]).toBeCloseTo(531.162, 3);
      // Reshaped and moved: reported as reshaped, the centre shift as a figure.
      expect(segment.centreShift?.distanceMm).toBeCloseTo(50.15, 1);
    }
    expect(result.moved.map((p) => p.code)).toEqual(['P-025', 'P-026', 'P-027']);
    for (const gripper of result.moved) {
      expect(gripper.shift?.distanceMm).toBeCloseTo(50, 3);
      expect(gripper.shift?.direction?.[2]).toBeCloseTo(0, 6);
    }
    expect(result.unchanged.map((p) => p.code)).toEqual(['P-007', 'P-021']);
  });

  test('the pinwheel lamp: 6 unlinked solids, the four planks sharing a shape, nothing else', async () => {
    const { app } = await designWith(new Uint8Array(readFileSync(pinwheelPath)));
    await importModel(app);
    const result = reconciled(await reconciliationOf(app));
    expect(result.counts).toEqual({
      unchanged: 0,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 0,
      unlinked: 6,
      missing: 0,
      identicalGroups: 0,
    });
    expect(result.unlinked.map((u) => [u.objectName, u.sameShapeAs])).toEqual([
      ['Globe', []],
      ['Plank1', ['Plank2', 'Plank3', 'Plank4']],
      ['Plank2', ['Plank1', 'Plank3', 'Plank4']],
      ['Plank3', ['Plank1', 'Plank2', 'Plank4']],
      ['Plank4', ['Plank1', 'Plank2', 'Plank3']],
      ['StoneBase', []],
    ]);
    expect(result.unlinked.every((u) => u.suggestedPartCodes.length === 0)).toBe(true);
  });

  test('a duplicated ID gives only the stop, and adoption is refused until it is settled', async () => {
    const variant = await variantOf(fixtureModelPaths['hex-pendant'], [
      { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
    ]);
    const { app } = await designWith(variant);
    expect((await importModel(app)).status).toBe(422);
    expect(await reconciliationOf(app)).toEqual({
      status: 'stopped',
      duplicateIds: [{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] }],
    });
    const refused = await command(app, 'adoptParts', { designCode: 'HX-001', codes: ['P-003'] });
    expect(refused.status).toBe(409);
    expect(apiFailureSchema.parse(await refused.json()).reason).toBe('import-stopped');
  });

  test('a missing part is offered the unlinked solids of the same shape, four equally matching, none applied', async () => {
    // The plan gets a part P-001 recorded by hand with Plank1's geometry, to test the read alone;
    // reconcile-commands.test.ts reaches the same state through the stamp and reassigns the part.
    const { app, library, designFolder } = await designWith(new Uint8Array(readFileSync(pinwheelPath)));
    await importModel(app);
    const geometry = geometrySchema.parse(
      JSON.parse(readFileSync(path.join(designFolder, 'derived', 'geometry.json'), 'utf8')),
    );
    const plank = geometry.unlinkedSolids.find((solid) => solid.objectName === 'Plank1');
    if (plank === undefined) throw new Error('no Plank1');
    const row = findDesign(library.db, 'HX-001');
    const draft = library.db.select().from(revision).all()[0];
    if (row === undefined || draft === undefined) throw new Error('no design');
    const partId = insertPart(library.db, {
      revisionId: draft.id,
      code: 'P-001',
      layerId: fixedLayers[1].id,
      kind: 'made',
      materialId: null,
    });
    library.db
      .insert(partGeometry)
      .values(
        partGeometryValues(
          partId,
          {
            ...plank,
            crafterId: 'P-001',
            problems: [],
            hints: { layer: null, material: null, kind: null, note: null },
            placementFingerprint: null,
          },
          new Date(),
        ),
      )
      .run();

    const result = reconciled(await reconciliationOf(app));
    expect(result.counts).toMatchObject({ unchanged: 0, missing: 1, unlinked: 6, toAdopt: 0 });
    const planks = ['Plank1', 'Plank2', 'Plank3', 'Plank4'];
    expect(result.missing).toEqual([
      {
        code: 'P-001',
        lastObjectName: 'Plank1',
        lastLabel: 'Oak plank 1',
        lastFinishedSize: expect.objectContaining({ sizesMm: [22, 140, 1400] }) as unknown,
        suggestedSolids: planks,
      },
    ]);
    for (const name of planks) {
      expect(result.unlinked.find((u) => u.objectName === name)?.suggestedPartCodes).toEqual(['P-001']);
    }
    expect(result.unlinked.find((u) => u.objectName === 'Globe')?.suggestedPartCodes).toEqual([]);
  });

  test('an empty CrafterId is listed to adopt with an invalid code, and cannot be adopted', async () => {
    const variant = await variantOf(fixtureModelPaths['hex-pendant'], [
      { op: 'set-crafter-id', objectName: 'Segment3', crafterId: '' },
    ]);
    const { app } = await designWith(variant);
    await importModel(app);
    const result = reconciled(await reconciliationOf(app));
    expect(result.toAdopt.find((p) => p.objectName === 'Segment3')).toMatchObject({
      code: '',
      hasValidCode: false,
    });
    expect((await command(app, 'adoptParts', { designCode: 'HX-001', codes: [''] })).status).toBe(400);
    // The other 27 are unaffected.
    expect((await command(app, 'adoptParts', { designCode: 'HX-001', codes: ['P-001'] })).status).toBe(200);
  });
});
