// Roadmap V1.3 on the server with a stand-in for the bridge: the reconciliation read and
// `adoptParts`. The same against the real FreeCAD and the fixtures is in freecad.test.ts.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Geometry, ImportOutcome } from '@crafter/bridge';
import { allocateCode, databaseRefusalOf, eq, fixedLayers, revision, type Library } from '@crafter/schema';
import {
  adoptPartsResponseSchema,
  apiFailureSchema,
  reconciliationResponseSchema,
} from '@crafter/schema/api';
import { afterEach, describe, expect, test } from 'vitest';
import { sha256Of } from './design-files.ts';
import { findDesign } from './designs.ts';
import type { ImportModel } from './model-import.ts';
import { insertPart } from './reconcile.ts';
import {
  attachRequest,
  command,
  hexPendantBytes,
  removeTempFolders,
  startApp,
  tempFolder,
  type RunningApp,
} from './test-support.ts';

const running: RunningApp[] = [];
afterEach(() => {
  for (const app of running.splice(0)) app.close();
  removeTempFolders();
});

type GeometryPart = Geometry['parts'][number];

/** The finished size every `part` below has, as the API gives it (without the bridge's `method`). */
const plankSize = {
  sizesMm: [22, 140, 1400],
  axes: [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
};

const part = (crafterId: string, objectName: string, over: Partial<GeometryPart> = {}): GeometryPart => ({
  crafterId,
  objectName,
  label: objectName,
  typeId: 'Part::Feature',
  problems: [],
  hints: { layer: 'wood', material: 'Oak, European', kind: 'made', note: null },
  measures: {
    volumeMm3: 1000,
    areaMm2: 600,
    solidCount: 1,
    faceCount: 6,
    edgeCount: 12,
    centreMm: [0, 0, 0],
    axisAlignedBox: { minMm: [0, 0, 0], maxMm: [1, 1, 1], sizeMm: [1, 1, 1] },
    finishedSize: {
      sizesMm: [22, 140, 1400],
      axes: [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      method: 'planar-faces',
    },
  },
  shapeFingerprint: 'v1:plank',
  placementFingerprint: `v1:${objectName}`,
  ...over,
});

/** A stand-in bridge whose model holds whatever `parts()` says when it is called. */
function standIn(parts: () => GeometryPart[]): ImportModel {
  return (input) => {
    mkdirSync(input.outputDir, { recursive: true });
    const geometry: Geometry = {
      schemaVersion: 2,
      model: {
        sha256: sha256Of(readFileSync(input.modelPath)),
        fileName: 'model.FCStd',
        documentName: 'm',
        objectCount: 0,
      },
      freecad: { version: ['26', '3', '0'], majorMinor: '26.3' },
      mesh: { file: 'parts.glb', linearDeflectionMm: 0.1, nodeCount: 0 },
      parts: parts(),
      unlinkedSolids: [],
      helperCount: 0,
      staleObjectNames: [],
      parameters: [],
      unsupportedObjects: [],
      conventionFindings: [],
    };
    const geometryPath = path.join(input.outputDir, 'geometry.json');
    const glbPath = path.join(input.outputDir, 'parts.glb');
    writeFileSync(geometryPath, JSON.stringify(geometry));
    writeFileSync(glbPath, 'glTF');
    return Promise.resolve({
      ok: true,
      geometry,
      geometryPath,
      glbPath,
      summary: {
        geometryFile: 'geometry.json',
        glbFile: 'parts.glb',
        glb: {
          nodeCount: 0,
          unlinkedNodeCount: 0,
          primitiveCount: 0,
          triangleCount: 0,
          byteCount: 4,
          jsonChunkByteCount: 0,
        },
        modelSha256: geometry.model.sha256,
        partCount: geometry.parts.length,
        unlinkedCount: 0,
        unsupportedCount: 0,
        findingCount: 0,
        timingsMs: {},
      },
      diagnostics: { pid: null, exitCode: null, signal: null, wallMs: 0, logPath: null },
    } satisfies ImportOutcome);
  };
}

async function design(parts: () => GeometryPart[]) {
  const folder = path.join(tempFolder(), 'library');
  const app = await startApp(folder, { importModel: standIn(parts) });
  running.push(app);
  await command(app.app, 'createDesign', { code: 'PL-001', name: 'Plank lamp' });
  await attachRequest(app.app, 'PL-001', hexPendantBytes());
  const designFolder = path.join(folder, 'designs', 'PL-001-plank-lamp');
  return { ...app, designFolder, modelPath: path.join(designFolder, 'model', 'model.FCStd') };
}

const importModel = (app: RunningApp['app']) => command(app, 'importModel', { designCode: 'PL-001' });
const adopt = (app: RunningApp['app'], codes: string[]) =>
  command(app, 'adoptParts', { designCode: 'PL-001', codes });
const readReconciliation = async (app: RunningApp['app']) => {
  const response = await app.request('/api/designs/PL-001/reconciliation');
  const json: unknown = await response.json();
  return { status: response.status, json };
};
const reconciliationOf = async (app: RunningApp['app']) => {
  const { status, json } = await readReconciliation(app);
  expect(status).toBe(200);
  const body = reconciliationResponseSchema.parse(json);
  if (body.reconciliation.status !== 'reconciled') throw new Error('stopped');
  return { ...body, reconciliation: body.reconciliation };
};
const failureOf = async (response: Response) => ({
  status: response.status,
  body: apiFailureSchema.parse(await response.json()),
});

function release(library: Library) {
  const row = findDesign(library.db, 'PL-001');
  if (row === undefined) throw new Error('no design');
  library.db
    .update(revision)
    .set({ status: 'released', releasedAt: '2026-12-24T16:00:00.000Z', snapshotSha256: 'b'.repeat(64) })
    .where(eq(revision.designId, row.id))
    .run();
  return row;
}

describe('the reconciliation read', () => {
  test('is a typed 409 before the model is imported, and once its output is gone', async () => {
    const { app, designFolder } = await design(() => [part('P-001', 'Plank1')]);
    expect(await failureOf(await app.request('/api/designs/PL-001/reconciliation'))).toMatchObject({
      status: 409,
      body: { reason: 'not-imported' },
    });
    await importModel(app);
    expect((await readReconciliation(app)).status).toBe(200);
    rmSync(path.join(designFolder, 'derived'), { recursive: true });
    expect(await failureOf(await app.request('/api/designs/PL-001/reconciliation'))).toMatchObject({
      status: 409,
      body: { reason: 'not-imported' },
    });
  });

  test('says when the file changed since the import it describes', async () => {
    const { app, modelPath } = await design(() => [part('P-001', 'Plank1')]);
    await importModel(app);
    writeFileSync(modelPath, 'saved again in FreeCAD');
    const body = await reconciliationOf(app);
    expect(body.modelState).toBe('changed-since-import');
    expect(body.importedSha256).toBe(sha256Of(hexPendantBytes()));
  });

  test('writes nothing', async () => {
    const { app, library } = await design(() => [part('P-001', 'Plank1')]);
    await importModel(app);
    const before = library.sqlite.prepare('SELECT count(*) AS n FROM plan_object').get();
    await reconciliationOf(app);
    expect(library.sqlite.prepare('SELECT count(*) AS n FROM plan_object').get()).toEqual(before);
  });
});

describe('adoptParts', () => {
  test('takes the parts into the plan with their codes, hints and geometry; the counter is raised', async () => {
    const { app, library } = await design(() => [
      part('P-007', 'Plank1'),
      part('P-002', 'Base', {
        hints: { layer: 'Stone', material: 'Granite', kind: 'part', note: null },
        shapeFingerprint: 'v1:base',
      }),
      part('P-003', 'Strip', {
        hints: { layer: null, material: null, kind: null, note: null },
        shapeFingerprint: 'v1:s',
      }),
    ]);
    await importModel(app);
    expect((await reconciliationOf(app)).reconciliation.counts.toAdopt).toBe(3);

    const response = await adopt(app, ['P-007', 'P-002', 'P-003']);
    expect(response.status).toBe(200);
    const body = adoptPartsResponseSchema.parse(await response.json());
    expect(body.adopted).toEqual([
      { code: 'P-002', layerCode: 'stone', kind: 'made', materialCode: null },
      { code: 'P-003', layerCode: 'wood', kind: 'made', materialCode: null },
      { code: 'P-007', layerCode: 'wood', kind: 'made', materialCode: 'oak' },
    ]);
    // "part" maps to made (D15), so it is not reported; no kind hint at all is.
    expect(body.unmapped).toEqual([
      { code: 'P-002', field: 'material', hint: 'Granite', applied: null },
      { code: 'P-003', field: 'layer', hint: null, applied: 'wood' },
      { code: 'P-003', field: 'kind', hint: null, applied: 'made' },
    ]);

    const after = await reconciliationOf(app);
    expect(after.reconciliation.unchanged.map((p) => p.code)).toEqual(['P-002', 'P-003', 'P-007']);
    expect(after.reconciliation.counts).toMatchObject({
      toAdopt: 0,
      unchanged: 3,
      shapeChanged: 0,
      moved: 0,
    });

    const row = findDesign(library.db, 'PL-001');
    expect(allocateCode(library.db, row?.id ?? '', 'part')).toBe('P-008');
  });

  test('refuses a code that is not to adopt, and adopts nothing of the request', async () => {
    const { app } = await design(() => [part('P-001', 'Plank1')]);
    await importModel(app);
    await adopt(app, ['P-001']);
    const { status, body } = await failureOf(await adopt(app, ['P-001', 'P-009']));
    expect(status).toBe(409);
    expect(body).toMatchObject({ reason: 'not-adoptable', issues: ['P-001', 'P-009'] });
    expect((await failureOf(await adopt(app, []))).status).toBe(400);
    expect((await failureOf(await adopt(app, ['X-1']))).status).toBe(400);
  });

  test('refuses while the model has changed since its import', async () => {
    const { app, modelPath } = await design(() => [part('P-001', 'Plank1')]);
    await importModel(app);
    writeFileSync(modelPath, 'saved again');
    expect(await failureOf(await adopt(app, ['P-001']))).toMatchObject({
      status: 409,
      body: { reason: 'model-changed-since-import' },
    });
  });

  test('refuses a released revision, and the trigger refuses when the check is bypassed', async () => {
    const { app, library } = await design(() => [part('P-001', 'Plank1')]);
    await importModel(app);
    const row = release(library);
    expect(await failureOf(await adopt(app, ['P-001']))).toMatchObject({
      status: 409,
      body: { reason: 'revision-not-draft' },
    });
    expect(await failureOf(await app.request('/api/designs/PL-001/reconciliation'))).toMatchObject({
      status: 409,
      body: { reason: 'revision-not-draft' },
    });
    const released = library.db.select().from(revision).where(eq(revision.designId, row.id)).get();
    let refusal: unknown = null;
    try {
      insertPart(library.db, {
        revisionId: released?.id ?? '',
        code: 'P-001',
        layerId: fixedLayers[1].id,
        kind: 'made',
        materialId: null,
      });
    } catch (error) {
      refusal = databaseRefusalOf(error);
    }
    expect(refusal).toEqual({ reason: 'revision_not_draft', table: 'plan_object' });
  });
});

describe('after adoption, the next import is compared with what was adopted', () => {
  test('moved, reshaped and missing parts', async () => {
    let parts = [part('P-001', 'Plank1'), part('P-002', 'Plank2'), part('P-003', 'Plank3')];
    const { app, modelPath } = await design(() => parts);
    await importModel(app);
    await adopt(app, ['P-001', 'P-002', 'P-003']);
    expect((await reconciliationOf(app)).reconciliation.identicalGroups).toEqual([
      { shapeFingerprint: 'v1:plank', codes: ['P-001', 'P-002', 'P-003'], isConfirmed: false },
    ]);

    const base = part('P-001', 'Plank1');
    parts = [
      part('P-001', 'Plank1', {
        placementFingerprint: 'v1:elsewhere',
        measures: base.measures === null ? null : { ...base.measures, centreMm: [0, 30, 40] },
      }),
      part('P-002', 'Plank2', { shapeFingerprint: 'v1:longer' }),
    ];
    writeFileSync(modelPath, 'saved again in FreeCAD');
    await importModel(app);
    const { reconciliation } = await reconciliationOf(app);
    expect(reconciliation.moved).toEqual([
      {
        code: 'P-001',
        objectName: 'Plank1',
        label: 'Plank1',
        shift: { distanceMm: 50, direction: [0, 0.6, 0.8] },
        finishedSize: plankSize,
      },
    ]);
    expect(reconciliation.shapeChanged.map((p) => p.code)).toEqual(['P-002']);
    expect(reconciliation.missing).toEqual([
      {
        code: 'P-003',
        lastObjectName: 'Plank3',
        lastLabel: 'Plank3',
        lastFinishedSize: plankSize,
        suggestedSolids: [],
      },
    ]);
  });
});
