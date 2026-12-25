// Roadmap V1.9 and V1.10, the server side: the part's record, materials, design details, the
// author, identical groups and the cut list, against real FreeCAD imports of the hex pendant in
// temporary libraries, through `app.request()`. Variants are made by the bridge's test job from
// temporary copies. Nothing under `fixtures/` is written; the last tests check that, and that no
// temporary folder or job log is left. `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD tests.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBridge, defaultExpectedMajorMinor, readGlbJson, resolveFreecadcmdPath } from '@crafter/bridge';
import { eq, fixedLayers, planObject, revision } from '@crafter/schema';
import {
  adoptPartsResponseSchema,
  apiFailureSchema,
  authorResponseSchema,
  confirmIdenticalGroupResponseSchema,
  createMaterialResponseSchema,
  cutListPrintResponseSchema,
  cutListResponseSchema,
  designDetailSchema,
  designPartsResponseSchema,
  glbMediaType,
  importModelResponseSchema,
  materialListSchema,
  partRecordResponseSchema,
  splitFromIdenticalGroupResponseSchema,
  type CutList,
  type PartRecordResponse,
} from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { sha256Of } from './design-files.ts';
import type { ImportModel } from './model-import.ts';
import { attachRequest, command, startApp, stampMustNotRun, type RunningApp } from './test-support.ts';

const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';
const freecadTimeoutMs = 120_000;

const fixturesFolder = fileURLToPath(new URL('../../../fixtures/', import.meta.url));
const hexFixture = path.join(fixturesFolder, 'hex-pendant', 'hex_pendant_test.FCStd');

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

const temporary: string[] = [];
const tempFolder = (prefix = 'crafter-records-test-') => {
  const folder = mkdtempSync(path.join(tmpdir(), prefix));
  temporary.push(folder);
  return folder;
};
const logDir = tempFolder('crafter-records-logs-');
const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(),
  expectedMajorMinor: defaultExpectedMajorMinor,
  logDir,
});
const realImport: ImportModel = (input) => bridge.importModel(input);

const running: RunningApp[] = [];
afterAll(() => {
  for (const app of running.splice(0)) app.close();
  for (const folder of temporary.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const code = (n: number) => `P-${String(n).padStart(3, '0')}`;
const codes = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => code(from + i));
const bytesOf = (file: string) => new Uint8Array(readFileSync(file));

async function variantOf(source: Uint8Array, changes: readonly object[]): Promise<Uint8Array> {
  const folder = tempFolder('crafter-records-variant-');
  const sourcePath = path.join(folder, 'source.FCStd');
  writeFileSync(sourcePath, source);
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_variant.py',
    input: { sourcePath, targetPath: path.join(folder, 'variant.FCStd'), changes },
    valueSchema: z.object({ targetPath: z.string() }),
  });
  if (!outcome.ok) throw new Error(`variant failed: ${outcome.reason}: ${outcome.message}`);
  return bytesOf(outcome.value.targetPath);
}

interface Result {
  readonly status: number;
  readonly json: unknown;
}
async function post(app: RunningApp, name: string, body: object): Promise<Result> {
  const response = await command(app.app, name, body);
  return { status: response.status, json: await response.json() };
}
async function get(app: RunningApp, url: string): Promise<Result> {
  const response = await app.app.request(url);
  return { status: response.status, json: await response.json() };
}
function okAs<T>(schema: z.ZodType<T>, result: Result): T {
  expect(result.status, JSON.stringify(result.json)).toBe(200);
  return schema.parse(result.json);
}
const refusal = (result: Result) => ({ status: result.status, body: apiFailureSchema.parse(result.json) });

/** HX-001 with the hex pendant attached, imported and all 28 parts adopted. */
async function hexDesign(): Promise<RunningApp> {
  const app = await startApp(path.join(tempFolder(), 'library'), {
    importModel: realImport,
    stampModel: stampMustNotRun,
  });
  running.push(app);
  expect((await command(app.app, 'createDesign', { code: 'HX-001', name: 'Hex pendant' })).status).toBe(200);
  expect((await attachRequest(app.app, 'HX-001', bytesOf(hexFixture))).status).toBe(200);
  okAs(importModelResponseSchema, await post(app, 'importModel', { designCode: 'HX-001' }));
  okAs(
    adoptPartsResponseSchema,
    await post(app, 'adoptParts', { designCode: 'HX-001', codes: codes(1, 28) }),
  );
  return app;
}

const onPart = (app: RunningApp, name: string, partCode: string, body: object = {}) =>
  post(app, name, { designCode: 'HX-001', code: partCode, ...body });
const recordOf = async (app: RunningApp, partCode: string): Promise<PartRecordResponse['part']> =>
  okAs(partRecordResponseSchema, await get(app, `/api/designs/HX-001/parts/${partCode}`)).part;
const cutListOf = async (app: RunningApp): Promise<CutList> =>
  okAs(cutListResponseSchema, await get(app, '/api/designs/HX-001/cut-list')).cutList;
const rowsOf = (list: CutList) => list.groups.flatMap((g) => g.rows);
const confirmGroup = (app: RunningApp, groupCodes: readonly string[]) =>
  post(app, 'confirmIdenticalGroup', { designCode: 'HX-001', codes: groupCodes });

describe.skipIf(skipFreecad)('the part record (V1.9)', { timeout: freecadTimeoutMs }, () => {
  test('the parts for the model view: 28, unchanged, with hints mapped, proposals from the import', async () => {
    const app = await hexDesign();
    const body = okAs(designPartsResponseSchema, await get(app, '/api/designs/HX-001/parts'));
    expect(body.parts.map((p) => p.code)).toEqual(codes(1, 28));
    expect(body.parts.every((p) => p.modelState === 'unchanged' && p.hasMesh)).toBe(true);
    expect(body.parts.find((p) => p.code === 'P-002')).toMatchObject({
      objectName: 'Segment2',
      label: 'Ring segment 2',
      layerCode: 'wood',
      kind: 'made',
      material: { code: 'oak', isWood: true },
      isComplete: true,
    });
    // D15: the driver's hint "placeholder" is a bought part.
    expect(body.parts.find((p) => p.code === 'P-021')?.kind).toBe('bought');
    expect(body.unlinkedSolids).toEqual([]);
    expect(body.identicalProposals.map((p) => [p.codes, p.joinsLeaderCode])).toEqual([
      [codes(2, 6), null],
      [codes(8, 13), null],
      [codes(14, 19), null],
      [codes(22, 24), null],
      [codes(25, 27), null],
    ]);
  });

  test('one part: the model’s facts, the record, what follows; the grain trusted by D17', async () => {
    const app = await hexDesign();
    const p002 = await recordOf(app, 'P-002');
    expect(p002.fromModel).toMatchObject({ objectName: 'Segment2', label: 'Ring segment 2' });
    expect(p002.fromModel?.finishedSize?.sizesMm.map((s) => Math.round(s * 10) / 10)).toEqual([
      45, 60, 473.4,
    ]);
    expect(p002.lastSeen?.objectName).toBe('Segment2');
    expect(p002.record).toMatchObject({
      isOwn: true,
      kind: 'made',
      material: { code: 'oak' },
      grainDirection: null,
    });
    expect(p002.resolved.grain).toMatchObject({ state: 'default', sizeIndex: 2 });
    expect(p002.resolved.dimensions).toMatchObject({
      kind: 'measured',
      thicknessMm: 45,
      widthMm: 60,
      lengthAlong: 'grain',
    });
    expect(p002.group).toMatchObject({
      role: 'none',
      proposal: { codes: codes(2, 6), joinsLeaderCode: null },
    });
    expect(p002.cutListRow).toMatchObject({ leaderCode: 'P-002', quantity: 1 });
    // The canopy: 230.9 against 200 mm is not twice, so its grain must be chosen.
    const canopy = await recordOf(app, 'P-007');
    expect(canopy.resolved.grain).toEqual({ state: 'to-choose' });
    expect(canopy.resolved.missing).toEqual(['grain-not-chosen']);
    // The driver is not on the cut list.
    expect((await recordOf(app, 'P-021')).notOnCutList).toMatchObject({ kind: 'bought', quantity: 1 });
    // Parameters in millimetres are the length sources on offer.
    const page = okAs(partRecordResponseSchema, await get(app, '/api/designs/HX-001/parts/P-020'));
    expect(page.lengthParameters.map((p) => p.name)).toContain('led_len');
    expect(refusal(await get(app, '/api/designs/HX-001/parts/P-099'))).toMatchObject({
      status: 404,
      body: { reason: 'part-not-found' },
    });
  });

  test('material: an unknown code refused; the owner adds one (D12); a name taken refused', async () => {
    const app = await hexDesign();
    expect(
      refusal(await onPart(app, 'setPartMaterial', 'P-008', { materialCode: 'aluminium' })),
    ).toMatchObject({
      status: 404,
      body: { reason: 'material-not-found' },
    });
    const created = okAs(
      createMaterialResponseSchema,
      await post(app, 'createMaterial', { name: ' Aluminium,  anodised ', densityKgM3: 2700 }),
    );
    expect(created.material).toMatchObject({
      code: 'aluminium-anodised',
      name: 'Aluminium, anodised',
      isWood: false,
      densityKgM3: 2700,
    });
    expect(created.material.addedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect(refusal(await post(app, 'createMaterial', { name: 'aluminium, ANODISED' }))).toMatchObject({
      status: 409,
      body: { reason: 'material-name-taken' },
    });
    expect(refusal(await post(app, 'createMaterial', { name: 'Oak, european' }))).toMatchObject({
      status: 409,
      body: { reason: 'material-name-taken' },
    });
    const second = okAs(
      createMaterialResponseSchema,
      await post(app, 'createMaterial', { name: '2-core cable, 24 V side' }),
    );
    expect(second.material).toMatchObject({ code: 'm-2-core-cable-24-v-side', densityKgM3: null });
    const list = okAs(materialListSchema, await get(app, '/api/materials'));
    expect(list.materials.filter((m) => m.isWood)).toHaveLength(18);
    expect(list.materials.slice(18).map((m) => m.name)).toEqual([
      '2-core cable, 24 V side',
      'Aluminium, anodised',
    ]);

    const record = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setPartMaterial', 'P-008', { materialCode: 'aluminium-anodised' }),
    );
    expect(record.part.record.material).toEqual({
      code: 'aluminium-anodised',
      name: 'Aluminium, anodised',
      isWood: false,
    });
    // D16: no grain, no rough size for aluminium.
    expect(record.part.resolved).toMatchObject({
      hasGrainAndRoughSize: false,
      roughSize: { state: 'not-applicable' },
    });
    expect(
      refusal(
        await onPart(app, 'setRoughSize', 'P-008', {
          roughSize: { thicknessMm: 8, widthMm: 17, lengthMm: 350 },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'rough-size-not-applicable' },
    });
    expect(refusal(await onPart(app, 'setGrainDirection', 'P-008', { direction: [1, 0, 0] }))).toMatchObject({
      status: 409,
      body: { reason: 'grain-not-applicable' },
    });
    okAs(partRecordResponseSchema, await onPart(app, 'setPartMaterial', 'P-008', { materialCode: null }));
    expect((await recordOf(app, 'P-008')).resolved.missing).toEqual(['no-material']);
  });

  test('kind: bought takes a part off the cut list (D13)', async () => {
    const app = await hexDesign();
    const record = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setPartKind', 'P-028', { kind: 'bought' }),
    );
    expect(record.part).toMatchObject({ cutListRow: null, notOnCutList: { kind: 'bought' } });
    expect(refusal(await onPart(app, 'setPartKind', 'P-028', { kind: 'placeholder' }))).toMatchObject({
      status: 400,
      body: { reason: 'invalid-request' },
    });
  });

  test('grain: one of the three directions, either sign; anything else refused (D17)', async () => {
    const app = await hexDesign();
    const canopy = await recordOf(app, 'P-007');
    const axes = canopy.fromModel?.finishedSize?.axes;
    if (axes === undefined) throw new Error('the canopy has no finished size');
    expect(refusal(await onPart(app, 'setGrainDirection', 'P-007', { direction: [1, 1, 1] }))).toMatchObject({
      status: 409,
      body: { reason: 'not-a-part-direction' },
    });
    const [x, y, z] = axes[1];
    const chosen = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setGrainDirection', 'P-007', { direction: [-x, -y, -z] }),
    );
    expect(chosen.part.record.grainDirection).toEqual(axes[1]);
    expect(chosen.part.resolved.grain).toMatchObject({ state: 'chosen', sizeIndex: 1, lengthMm: 200 });
    expect(chosen.part.resolved.dimensions).toMatchObject({
      thicknessMm: 30,
      lengthMm: 200,
      lengthAlong: 'grain',
    });
    expect(chosen.part.resolved.isComplete).toBe(true);
    const cleared = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setGrainDirection', 'P-007', { direction: null }),
    );
    expect(cleared.part.resolved.grain).toEqual({ state: 'to-choose' });
  });

  test('rough size: refused smaller than finished, naming the part, the direction and both figures', async () => {
    const app = await hexDesign();
    const refused = refusal(
      await onPart(app, 'setRoughSize', 'P-002', {
        roughSize: { thicknessMm: 50, widthMm: 55, lengthMm: 500 },
      }),
    );
    expect(refused).toMatchObject({
      status: 409,
      body: {
        reason: 'rough-smaller-than-finished',
        roughSizeConflicts: [{ direction: 'width', roughMm: 55, finishedMm: 60 }],
      },
    });
    expect(refused.body.message).toBe(
      'P-002: the rough width, 55 mm, is less than the finished width, 60 mm.',
    );
    // The canopy's grain is not known: its length cannot be told from its width yet.
    expect(
      refusal(
        await onPart(app, 'setRoughSize', 'P-007', {
          roughSize: { thicknessMm: 35, widthMm: 210, lengthMm: 250 },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'grain-not-determined' },
    });
    const set = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setRoughSize', 'P-002', {
        roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 },
      }),
    );
    expect(set.part.resolved.roughSize).toEqual({
      state: 'entered',
      size: { thicknessMm: 50, widthMm: 65, lengthMm: 500 },
      conflicts: [],
    });
    expect(
      refusal(
        await onPart(app, 'setRoughSize', 'P-002', {
          roughSize: { thicknessMm: 0, widthMm: 65, lengthMm: 500 },
        }),
      ),
    ).toMatchObject({
      status: 400,
    });
  });

  test('length source (D14): the LED strip has none until led_len is chosen; a box that is its size refuses one', async () => {
    const app = await hexDesign();
    const before = await recordOf(app, 'P-020');
    expect(before.resolved.lengthSource).toMatchObject({ isBoxTheSize: false, source: 'none' });
    expect(before.resolved.dimensions.kind).toBe('no-length');
    expect(before.resolved.missing).toEqual(['no-material', 'no-length']);
    expect(
      refusal(
        await onPart(app, 'setLengthSource', 'P-020', {
          source: { kind: 'parameter', parameterName: 'gone' },
        }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'parameter-not-found', parameterName: 'gone' },
    });
    const chosen = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setLengthSource', 'P-020', {
        source: { kind: 'parameter', parameterName: 'led_len' },
      }),
    );
    expect(chosen.part.resolved.dimensions).toMatchObject({
      kind: 'length-only',
      source: 'parameter',
      parameterName: 'led_len',
    });
    const length =
      chosen.part.resolved.dimensions.kind === 'length-only' ? chosen.part.resolved.dimensions.lengthMm : 0;
    expect(Math.round(length * 10) / 10).toBe(2068.1);
    const typed = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setLengthSource', 'P-020', { source: { kind: 'typed', lengthMm: 2100 } }),
    );
    expect(typed.part.resolved.dimensions).toMatchObject({
      kind: 'length-only',
      source: 'typed',
      lengthMm: 2100,
    });
    expect(typed.part.record).toMatchObject({ lengthParameterName: null, typedLengthMm: 2100 });
    expect(
      refusal(await onPart(app, 'setLengthSource', 'P-002', { source: { kind: 'typed', lengthMm: 480 } })),
    ).toMatchObject({
      status: 409,
      body: { reason: 'box-is-its-size' },
    });
    const box = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setLengthSource', 'P-020', { source: { kind: 'box' } }),
    );
    expect(box.part.record).toMatchObject({ lengthParameterName: null, typedLengthMm: null });
  });

  test('identical groups: confirm, a follower has no record, split out, leader succession (D22)', async () => {
    const app = await hexDesign();
    expect(refusal(await confirmGroup(app, ['P-001', 'P-002']))).toMatchObject({
      status: 409,
      body: { reason: 'not-identical' },
    });
    okAs(
      partRecordResponseSchema,
      await onPart(app, 'setRoughSize', 'P-002', {
        roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 },
      }),
    );
    const confirmed = okAs(confirmIdenticalGroupResponseSchema, await confirmGroup(app, codes(2, 6)));
    expect(confirmed).toMatchObject({ leaderCode: 'P-002', followerCodes: codes(3, 6) });
    const follower = await recordOf(app, 'P-004');
    expect(follower.record).toMatchObject({
      isOwn: false,
      material: { code: 'oak' },
      roughSize: { widthMm: 65 },
    });
    expect(follower.group).toMatchObject({ role: 'follower', leaderCode: 'P-002', memberCodes: codes(2, 6) });
    expect(refusal(await onPart(app, 'setPartMaterial', 'P-004', { materialCode: 'ash' }))).toMatchObject({
      status: 409,
      body: { reason: 'part-is-follower' },
    });
    expect(refusal(await confirmGroup(app, ['P-004', 'P-001']))).toMatchObject({ status: 409 });
    expect(rowsOf(await cutListOf(app)).find((r) => r.leaderCode === 'P-002')?.quantity).toBe(5);

    // P-004 leaves with a copy of P-002's record, without the rough size, and stands alone.
    const split = okAs(
      splitFromIdenticalGroupResponseSchema,
      await onPart(app, 'splitFromIdenticalGroup', 'P-004'),
    );
    expect(split).toMatchObject({
      code: 'P-004',
      leaderCode: 'P-002',
      followerCodes: ['P-003', 'P-005', 'P-006'],
    });
    expect((await recordOf(app, 'P-004')).record).toMatchObject({
      isOwn: true,
      kind: 'made',
      material: { code: 'oak' },
      roughSize: null,
    });
    expect((await recordOf(app, 'P-004')).group).toMatchObject({
      role: 'none',
      isStandingAlone: true,
      proposal: null,
    });
    const parts = okAs(designPartsResponseSchema, await get(app, '/api/designs/HX-001/parts'));
    expect(parts.identicalProposals.some((p) => p.codes.includes('P-004'))).toBe(false);
    expect(refusal(await onPart(app, 'splitFromIdenticalGroup', 'P-004'))).toMatchObject({
      status: 409,
      body: { reason: 'not-grouped' },
    });

    // The leader leaves: P-003 leads with the whole record, rough size included.
    const leaderOut = okAs(
      splitFromIdenticalGroupResponseSchema,
      await onPart(app, 'splitFromIdenticalGroup', 'P-002'),
    );
    expect(leaderOut).toMatchObject({ leaderCode: 'P-003', followerCodes: ['P-005', 'P-006'] });
    expect((await recordOf(app, 'P-003')).record).toMatchObject({
      isOwn: true,
      roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 },
    });
    expect((await recordOf(app, 'P-002')).group).toMatchObject({ role: 'none', isStandingAlone: true });
    // The owner may still put a part standing alone back.
    okAs(confirmIdenticalGroupResponseSchema, await confirmGroup(app, ['P-003', 'P-004']));
    expect((await recordOf(app, 'P-004')).group).toMatchObject({ role: 'follower', leaderCode: 'P-003' });
  });

  test('layer (FR-31, FR-37): set from the six; a follower is on its leader’s layer, the group moves together', async () => {
    const app = await hexDesign();
    const layersOf = async () =>
      new Map(
        okAs(designPartsResponseSchema, await get(app, '/api/designs/HX-001/parts')).parts.map((p) => [
          p.code,
          p.layerCode,
        ]),
      );
    const before = await layersOf();
    expect(before.get('P-002')).toBe('wood');

    // Any of the six, answered as the part's record and read by the parts list.
    const moved = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setPartLayer', 'P-001', { layerCode: 'stone' }),
    );
    expect(moved.part.layerCode).toBe('stone');
    expect((await layersOf()).get('P-001')).toBe('stone');
    for (const { code: layerCode } of fixedLayers) {
      okAs(partRecordResponseSchema, await onPart(app, 'setPartLayer', 'P-007', { layerCode }));
      expect((await recordOf(app, 'P-007')).layerCode).toBe(layerCode);
    }
    // Only those: an unknown layer is a 404 naming it, a code that is no lookup code a 400.
    expect(refusal(await onPart(app, 'setPartLayer', 'P-001', { layerCode: 'glass' }))).toMatchObject({
      status: 404,
      body: { reason: 'layer-not-found', message: expect.stringContaining('glass') as unknown },
    });
    expect(refusal(await onPart(app, 'setPartLayer', 'P-001', { layerCode: 'Stone' }))).toMatchObject({
      status: 400,
    });
    expect((await layersOf()).get('P-001')).toBe('stone');

    // A part on its own layer joins a group: it goes onto the leader's.
    okAs(partRecordResponseSchema, await onPart(app, 'setPartLayer', 'P-004', { layerCode: 'finish' }));
    okAs(confirmIdenticalGroupResponseSchema, await confirmGroup(app, codes(2, 6)));
    let layers = await layersOf();
    expect(codes(2, 6).map((c) => layers.get(c))).toEqual(Array(5).fill('wood'));
    // A follower's layer is not its own to set; the leader's moves the whole group, rows included.
    expect(refusal(await onPart(app, 'setPartLayer', 'P-004', { layerCode: 'base' }))).toMatchObject({
      status: 409,
      body: { reason: 'part-is-follower' },
    });
    const leader = okAs(
      partRecordResponseSchema,
      await onPart(app, 'setPartLayer', 'P-002', { layerCode: 'electrical' }),
    );
    expect(leader.part.layerCode).toBe('electrical');
    layers = await layersOf();
    expect(codes(2, 6).map((c) => layers.get(c))).toEqual(Array(5).fill('electrical'));
    expect((await recordOf(app, 'P-005')).layerCode).toBe('electrical');
    const storedLayerIds = app.library.db
      .select({ code: planObject.code, layerId: planObject.layerId })
      .from(planObject)
      .all()
      .filter((row) => codes(2, 6).includes(row.code))
      .map((row) => row.layerId);
    expect(new Set(storedLayerIds).size).toBe(1);
    // Nothing else moved.
    expect(layers.get('P-001')).toBe('stone');
    expect(layers.get('P-008')).toBe(before.get('P-008'));

    // A follower split out keeps the group's layer and from then on has its own.
    okAs(splitFromIdenticalGroupResponseSchema, await onPart(app, 'splitFromIdenticalGroup', 'P-004'));
    okAs(partRecordResponseSchema, await onPart(app, 'setPartLayer', 'P-002', { layerCode: 'base' }));
    layers = await layersOf();
    expect(layers.get('P-004')).toBe('electrical');
    expect(['P-002', 'P-003', 'P-005', 'P-006'].map((c) => layers.get(c))).toEqual(Array(4).fill('base'));
    // The leader leaves: the group, now led by P-003, stays on the layer it was on.
    okAs(splitFromIdenticalGroupResponseSchema, await onPart(app, 'splitFromIdenticalGroup', 'P-002'));
    layers = await layersOf();
    expect(['P-002', 'P-003', 'P-005', 'P-006'].map((c) => layers.get(c))).toEqual(Array(4).fill('base'));

    // A follower whose own row says otherwise (a group confirmed before this rule) reads its leader's.
    const finish = fixedLayers.find((l) => l.code === 'finish')?.id ?? '';
    app.library.db.update(planObject).set({ layerId: finish }).where(eq(planObject.code, 'P-006')).run();
    expect((await layersOf()).get('P-006')).toBe('base');
    expect((await recordOf(app, 'P-006')).layerCode).toBe('base');
  });

  test('design details (D21) and the author (D20)', async () => {
    const app = await hexDesign();
    const details = okAs(
      designDetailSchema,
      await post(app, 'updateDesignDetails', {
        designCode: 'HX-001',
        intendedUse: 'Pendant over a dining table',
        roomConditions: ' Heated living room ',
        targetMoistureContentPct: 9,
      }),
    );
    expect(details.design).toMatchObject({
      intendedUse: 'Pendant over a dining table',
      roomConditions: 'Heated living room',
      targetMoistureContentPct: 9,
    });
    expect(
      refusal(
        await post(app, 'updateDesignDetails', {
          designCode: 'HX-001',
          intendedUse: null,
          roomConditions: null,
          targetMoistureContentPct: 45,
        }),
      ),
    ).toMatchObject({
      status: 400,
    });
    expect(okAs(authorResponseSchema, await get(app, '/api/settings/author')).author).toBeNull();
    expect(okAs(authorResponseSchema, await post(app, 'setAuthor', { name: 'Radek' })).author).toBe('Radek');
    expect(okAs(authorResponseSchema, await get(app, '/api/settings/author')).author).toBe('Radek');
    expect(refusal(await post(app, 'setAuthor', { name: '  ' }))).toMatchObject({ status: 400 });
  });

  test('parts.glb is served for the design’s last import, and not without one', async () => {
    const app = await hexDesign();
    const response = await app.app.request('/api/designs/HX-001/parts.glb');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(glbMediaType);
    const read = readGlbJson(new Uint8Array(await response.arrayBuffer()));
    expect(read.ok && (read.gltf.nodes ?? []).map((n) => n.name)).toEqual(codes(1, 28));
    // D24: a model with solids that have no ID: they are in the GLB, marked, and in the parts read.
    expect((await command(app.app, 'createDesign', { code: 'PW-001', name: 'Pinwheel lamp' })).status).toBe(
      200,
    );
    const pinwheel = path.join(fixturesFolder, 'pinwheel-lamp', 'pinwheel_lamp_test.FCStd');
    expect((await attachRequest(app.app, 'PW-001', bytesOf(pinwheel))).status).toBe(200);
    okAs(importModelResponseSchema, await post(app, 'importModel', { designCode: 'PW-001' }));
    const pinwheelParts = okAs(designPartsResponseSchema, await get(app, '/api/designs/PW-001/parts'));
    expect(pinwheelParts.parts).toEqual([]);
    const solids = pinwheelParts.unlinkedSolids.map((u) => u.objectName);
    expect(solids).toEqual(['Globe', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'StoneBase']);
    const glb = readGlbJson(
      new Uint8Array(await (await app.app.request('/api/designs/PW-001/parts.glb')).arrayBuffer()),
    );
    expect(glb.ok && (glb.gltf.nodes ?? []).map((n) => [n.name, n['extras']])).toEqual(
      solids.map((objectName) => [`unlinked:${objectName}`, { crafter: { kind: 'unlinked', objectName } }]),
    );
    expect((await command(app.app, 'createDesign', { code: 'ST-001', name: 'Starter' })).status).toBe(200);
    expect(refusal(await get(app, '/api/designs/ST-001/parts.glb'))).toMatchObject({
      status: 409,
      body: { reason: 'no-model' },
    });
    expect(refusal(await get(app, '/api/designs/XX-001/parts.glb'))).toMatchObject({ status: 404 });
  });

  test('every command is refused on a revision that is not a draft; reads still answer the refusal', async () => {
    const app = await hexDesign();
    app.library.db
      .update(revision)
      .set({ status: 'released', releasedAt: '2026-12-24T16:00:00.000Z', snapshotSha256: 'b'.repeat(64) })
      .where(eq(revision.number, 1))
      .run();
    const commands: [string, object][] = [
      ['setPartMaterial', { code: 'P-008', materialCode: 'oak' }],
      ['setPartKind', { code: 'P-008', kind: 'bought' }],
      ['setPartLayer', { code: 'P-008', layerCode: 'stone' }],
      ['setGrainDirection', { code: 'P-007', direction: [1, 0, 0] }],
      ['setRoughSize', { code: 'P-002', roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 } }],
      ['setLengthSource', { code: 'P-020', source: { kind: 'parameter', parameterName: 'led_len' } }],
      ['confirmIdenticalGroup', { codes: codes(2, 6) }],
      ['splitFromIdenticalGroup', { code: 'P-002' }],
      ['updateDesignDetails', { intendedUse: null, roomConditions: null, targetMoistureContentPct: 9 }],
    ];
    for (const [name, body] of commands) {
      expect(refusal(await post(app, name, { designCode: 'HX-001', ...body })), name).toMatchObject({
        status: 409,
        body: { reason: 'revision-not-draft' },
      });
    }
    expect(refusal(await get(app, '/api/designs/HX-001/cut-list'))).toMatchObject({
      status: 409,
      body: { reason: 'revision-not-draft' },
    });
  });

  test('an unknown design or part is a 404; malformed input a 400', async () => {
    const app = await hexDesign();
    expect(
      refusal(await post(app, 'setPartKind', { designCode: 'XX-001', code: 'P-001', kind: 'made' })),
    ).toMatchObject({
      status: 404,
      body: { reason: 'design-not-found' },
    });
    expect(refusal(await onPart(app, 'setPartKind', 'P-099', { kind: 'made' }))).toMatchObject({
      status: 404,
      body: { reason: 'part-not-found' },
    });
    expect(refusal(await confirmGroup(app, ['P-002', 'P-002']))).toMatchObject({ status: 400 });
    expect(refusal(await confirmGroup(app, ['P-002', 'P-099']))).toMatchObject({
      status: 404,
      body: { reason: 'part-not-found' },
    });
    expect(refusal(await onPart(app, 'setGrainDirection', 'P-007', { direction: [1, 0] }))).toMatchObject({
      status: 400,
    });
  });
});

describe.skipIf(skipFreecad)('the cut list of the hex pendant (V1.10)', { timeout: freecadTimeoutMs }, () => {
  /** The owner's edits, as commands. */
  async function recordHexPendant(app: RunningApp): Promise<void> {
    for (const group of [codes(2, 6), codes(8, 13), codes(14, 19), codes(22, 24), codes(25, 27)]) {
      okAs(confirmIdenticalGroupResponseSchema, await confirmGroup(app, group));
    }
    const material = async (name: string) =>
      okAs(createMaterialResponseSchema, await post(app, 'createMaterial', { name })).material.code;
    const aluminium = await material('Aluminium, anodised');
    const polycarbonate = await material('Opal polycarbonate');
    const strip = await material('24 V LED strip, 2700 K');
    const rope = await material('Stainless steel wire rope');
    const cable = await material('2-core cable, 24 V side');
    for (const [partCode, materialCode] of [
      ['P-008', aluminium],
      ['P-014', polycarbonate],
      ['P-020', strip],
      ['P-022', rope],
      ['P-028', cable],
    ] as const) {
      okAs(partRecordResponseSchema, await onPart(app, 'setPartMaterial', partCode, { materialCode }));
    }
    okAs(partRecordResponseSchema, await onPart(app, 'setPartKind', 'P-025', { kind: 'bought' }));
  }

  test('five segments one row of 5, the sixth apart as same size, other shape; canopy and strip incomplete until chosen', async () => {
    const app = await hexDesign();
    await recordHexPendant(app);
    const list = await cutListOf(app);
    const rows = rowsOf(list);
    const row = (leader: string) => rows.find((r) => r.leaderCode === leader);

    expect(row('P-002')).toMatchObject({
      quantity: 5,
      codesLabel: { kind: 'range', firstCode: 'P-002', lastCode: 'P-006' },
      sameSizeOtherShapeAs: [],
      isComplete: true,
    });
    expect(row('P-001')).toMatchObject({
      quantity: 1,
      sameSizeOtherShapeAs: [
        { leaderCode: 'P-002', codesLabel: { kind: 'range', firstCode: 'P-002', lastCode: 'P-006' } },
      ],
      isComplete: true,
    });
    for (const leader of ['P-001', 'P-002']) {
      const d = row(leader)?.dimensions;
      if (d?.kind !== 'measured') throw new Error(`${leader}: ${JSON.stringify(d)}`);
      expect([d.thicknessMm, d.widthMm, Math.round(d.lengthMm * 10) / 10, d.lengthAlong]).toEqual([
        45,
        60,
        473.4,
        'grain',
      ]);
    }
    // 230.9 against 200 mm fails the twice rule: the canopy waits for its grain.
    expect(row('P-007')).toMatchObject({
      dimensions: { kind: 'unordered' },
      grain: { state: 'to-choose' },
      missing: ['grain-not-chosen'],
    });
    // The LED strip: made (D13), its box no size, no length until one is chosen.
    expect(row('P-020')).toMatchObject({ dimensions: { kind: 'no-length' }, missing: ['no-length'] });
    expect(list.listReasons).toEqual(['moisture-content-not-set']);

    // Rows plus parts not on the list equal the 28 parts (D13).
    expect(list.counts).toEqual({
      partCount: 28,
      onListPartCount: 24,
      notOnListPartCount: 4,
      rowCount: 8,
      incompleteRowCount: 2,
    });
    expect(
      rows.reduce((sum, r) => sum + r.quantity, 0) + list.notOnList.reduce((sum, n) => sum + n.quantity, 0),
    ).toBe(28);
    expect(list.notOnList.map((n) => [n.codesLabel, n.kind])).toEqual([
      [{ kind: 'single', code: 'P-021' }, 'bought'],
      [{ kind: 'range', firstCode: 'P-025', lastCode: 'P-027' }, 'bought'],
    ]);
    // Woods first, thickest first; then the other materials by name.
    expect(
      list.groups.map((g) =>
        g.heading.kind === 'wood'
          ? `${g.heading.material.code} ${g.heading.thicknessMm}`
          : g.heading.kind === 'material'
            ? g.heading.material.name
            : 'none',
      ),
    ).toEqual([
      'oak 45',
      'oak 30',
      '2-core cable, 24 V side',
      '24 V LED strip, 2700 K',
      'Aluminium, anodised',
      'Opal polycarbonate',
      'Stainless steel wire rope',
    ]);

    // The owner chooses: the canopy's grain along 230.9 mm, the strip's length from led_len, 9 %.
    const canopy = await recordOf(app, 'P-007');
    const longest = canopy.fromModel?.finishedSize?.axes[2];
    if (longest === undefined) throw new Error('no canopy axes');
    okAs(partRecordResponseSchema, await onPart(app, 'setGrainDirection', 'P-007', { direction: longest }));
    okAs(
      partRecordResponseSchema,
      await onPart(app, 'setLengthSource', 'P-020', {
        source: { kind: 'parameter', parameterName: 'led_len' },
      }),
    );
    okAs(
      designDetailSchema,
      await post(app, 'updateDesignDetails', {
        designCode: 'HX-001',
        intendedUse: null,
        roomConditions: null,
        targetMoistureContentPct: 9,
      }),
    );
    const complete = await cutListOf(app);
    expect(complete.isComplete).toBe(true);
    const strip = rowsOf(complete).find((r) => r.leaderCode === 'P-020');
    expect(strip?.dimensions).toMatchObject({
      kind: 'length-only',
      source: 'parameter',
      parameterName: 'led_len',
    });
    expect(strip?.dimensions.kind === 'length-only' && Math.round(strip.dimensions.lengthMm * 10) / 10).toBe(
      2068.1,
    );
    expect(rowsOf(complete).find((r) => r.leaderCode === 'P-007')?.dimensions).toMatchObject({
      kind: 'measured',
      thicknessMm: 30,
      widthMm: 200,
      lengthAlong: 'grain',
    });

    // The print data: the title block, the issue time made by the server now.
    okAs(authorResponseSchema, await post(app, 'setAuthor', { name: 'Radek' }));
    const print = okAs(cutListPrintResponseSchema, await get(app, '/api/designs/HX-001/cut-list/print'));
    expect(print.titleBlock).toEqual({
      document: 'Cut list',
      designCode: 'HX-001',
      designName: 'Hex pendant',
      revisionNumber: 1,
      revisionStatus: 'draft',
      isDraft: true,
      issuedAt: print.titleBlock.issuedAt,
      author: 'Radek',
      units: 'mm',
      modelFileName: 'model.FCStd',
      isIncomplete: false,
      rowCount: 8,
      incompleteRowCount: 0,
    });
    expect(Math.abs(Date.parse(print.titleBlock.issuedAt) - Date.now())).toBeLessThan(60_000);
    expect(print.cutList).toEqual(complete);
    // The time of the import the sizes come from, on the cut list and its print data.
    const read = okAs(cutListResponseSchema, await get(app, '/api/designs/HX-001/cut-list'));
    expect(read.importedAt).not.toBeNull();
    expect(Date.parse(read.importedAt ?? '')).toBeLessThanOrEqual(Date.parse(print.titleBlock.issuedAt));
    expect(print.importedAt).toBe(read.importedAt);
  });

  test('an incomplete list prints, saying so (D18)', async () => {
    const app = await hexDesign();
    const print = okAs(cutListPrintResponseSchema, await get(app, '/api/designs/HX-001/cut-list/print'));
    expect(print.titleBlock).toMatchObject({ author: null, isIncomplete: true });
    expect(print.titleBlock.incompleteRowCount).toBeGreaterThan(0);
  });

  test('a grain choice survives an import with ring_af changed; a tilted cable must be chosen again', async () => {
    const app = await hexDesign();
    // P-002's grain chosen along its long size; a suspension cable taken as an oak dowel, its grain
    // chosen along its length. Widening the ring keeps the segments' directions and tilts the cables.
    const p002 = await recordOf(app, 'P-002');
    const p022 = await recordOf(app, 'P-022');
    const segmentAxis = p002.fromModel?.finishedSize?.axes[2];
    const cableAxis = p022.fromModel?.finishedSize?.axes[2];
    if (segmentAxis === undefined || cableAxis === undefined) throw new Error('no axes');
    okAs(
      partRecordResponseSchema,
      await onPart(app, 'setGrainDirection', 'P-002', { direction: segmentAxis }),
    );
    okAs(partRecordResponseSchema, await onPart(app, 'setPartMaterial', 'P-022', { materialCode: 'oak' }));
    okAs(partRecordResponseSchema, await onPart(app, 'setGrainDirection', 'P-022', { direction: cableAxis }));
    expect((await recordOf(app, 'P-022')).resolved.grain).toMatchObject({ state: 'chosen', sizeIndex: 2 });

    const designFolder = path.join(app.library.folderPath, 'designs', 'HX-001-hex-pendant');
    const wider = await variantOf(bytesOf(path.join(designFolder, 'model', 'model.FCStd')), [
      { op: 'set-parameter', alias: 'ring_af', expression: '800 mm' },
    ]);
    expect((await attachRequest(app.app, 'HX-001', wider)).status).toBe(200);
    okAs(importModelResponseSchema, await post(app, 'importModel', { designCode: 'HX-001' }));

    const after = await recordOf(app, 'P-002');
    expect(after.modelState).toBe('shape-changed');
    expect(after.resolved.grain).toMatchObject({ state: 'chosen', sizeIndex: 2 });
    expect(
      after.resolved.dimensions.kind === 'measured' &&
        Math.round(after.resolved.dimensions.lengthMm * 10) / 10,
    ).toBe(531.2);
    const cable = await recordOf(app, 'P-022');
    expect(cable.resolved.grain).toEqual({ state: 'to-choose-again', storedDirection: cableAxis });
    expect(cable.resolved.missing).toEqual(['grain-to-choose-again']);
    // The stored choice is kept, not deleted, until the owner chooses again.
    expect(cable.record.grainDirection).toEqual(cableAxis);
  });
});

// These run last, and also when the FreeCAD tests are skipped.
describe('after the part record suite', () => {
  test('nothing under fixtures/ was written', () => {
    expect(fixtureHashes()).toEqual(fixturesBefore);
  });

  test('no job log went to the system temporary folder, and every temporary folder goes', () => {
    for (const app of running.splice(0)) app.close();
    const ours = new Set(readdirSync(logDir));
    expect(readdirSync(tmpdir()).filter((name) => ours.has(name))).toEqual([]);
    const folders = temporary.splice(0);
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
    expect(folders.filter((folder) => existsSync(folder))).toEqual([]);
  });
});
