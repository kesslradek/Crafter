// Roadmap V1.7: the reconcile commands that write the model, against the real FreeCAD, through
// `app.request()` on temporary libraries. Every model is a copy of a committed fixture inside a
// temporary library; variants are made by the bridge's test job or by the `stamp` job itself on
// temporary copies. Nothing under `fixtures/` is written, and the last tests check that, and that
// no temporary folder or job log is left. `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD tests.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBridge,
  defaultExpectedMajorMinor,
  geometrySchema,
  resolveFreecadcmdPath,
  type ImportInput,
  type StampInput,
} from '@crafter/bridge';
import {
  codeCounter,
  databaseRefusalOf,
  eq,
  part,
  partGeometry,
  peekCodes,
  planObject,
  revision,
  type Library,
} from '@crafter/schema';
import {
  adoptPartsResponseSchema,
  apiFailureSchema,
  confirmUnlinkedSolidsResponseSchema,
  deletePartResponseSchema,
  designDetailSchema,
  designPartsResponseSchema,
  importModelResponseSchema,
  reassignPartResponseSchema,
  reconciliationResponseSchema,
  resolveDuplicateIdResponseSchema,
} from '@crafter/schema/api';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { sha256Of } from './design-files.ts';
import { findDesign } from './designs.ts';
import type { ImportModel } from './model-import.ts';
import { partGeometryValues, storePartGeometry } from './part-geometry.ts';
import { deletePartRecord, type StampModel } from './reconcile-commands.ts';
import { attachRequest, command, startApp, type RunningApp } from './test-support.ts';

const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';
const freecadTimeoutMs = 120_000;

const fixture = (relative: string) =>
  fileURLToPath(new URL(`../../../fixtures/${relative}`, import.meta.url));
const fixtures = {
  hex: fixture('hex-pendant/hex_pendant_test.FCStd'),
  pinwheel: fixture('pinwheel-lamp/pinwheel_lamp_test.FCStd'),
  repeats: fixture('repeats/repeats_test.FCStd'),
  conventions: fixture('conventions/conventions_test.FCStd'),
};
const fixturesFolder = fixture('');

/** Every file under fixtures/ with its SHA-256, to show at the end that none was written. */
function fixtureHashes(): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of readdirSync(fixturesFolder, { recursive: true }).map(String).sort()) {
    const file = path.join(fixturesFolder, name);
    try {
      hashes[name] = sha256Of(readFileSync(file));
    } catch {
      // a folder
    }
  }
  return hashes;
}
const fixturesBefore = fixtureHashes();

// Temporary folders of this file, and the bridge's job logs, which go to a folder of their own so
// that none lands in the system temporary folder.
const temporary: string[] = [];
const tempFolder = (prefix = 'crafter-commands-test-') => {
  const folder = mkdtempSync(path.join(tmpdir(), prefix));
  temporary.push(folder);
  return folder;
};
const logDir = tempFolder('crafter-commands-logs-');
const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(),
  expectedMajorMinor: defaultExpectedMajorMinor,
  logDir,
});
const realImport: ImportModel = (input) => bridge.importModel(input);
const realStamp: StampModel = (input) => bridge.stampModel(input);

const running: RunningApp[] = [];
afterAll(() => {
  for (const app of running.splice(0)) app.close();
  for (const folder of temporary.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const bytesOf = (file: string) => new Uint8Array(readFileSync(file));
const code = (n: number) => `P-${String(n).padStart(3, '0')}`;
const hexCodes = Array.from({ length: 28 }, (_, i) => code(i + 1));
const pinwheelSolids = ['Globe', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'StoneBase'];

/** A variant of a model made by FreeCAD from a temporary copy (the bridge's test job), as bytes. */
async function variantOf(source: Uint8Array, changes: readonly object[]): Promise<Uint8Array> {
  const folder = tempFolder('crafter-commands-variant-');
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

/** A copy of a model with the IDs of some objects cleared, by the `stamp` job on a temporary copy. */
async function withIdsCleared(source: Uint8Array, objectNames: readonly string[]): Promise<Uint8Array> {
  const folder = path.join(tempFolder('crafter-commands-cleared-'), 'model');
  mkdirSync(folder);
  const modelPath = path.join(folder, 'model.FCStd');
  writeFileSync(modelPath, source);
  const outcome = await bridge.stampModel({
    modelPath,
    expectedSha256: sha256Of(source),
    operations: objectNames.map((objectName) => ({ op: 'clear', objectName })),
  });
  if (!outcome.ok) throw new Error(`clear failed: ${outcome.reason}: ${outcome.message}`);
  return bytesOf(modelPath);
}

interface DesignOptions {
  readonly importModel?: ImportModel;
  readonly stampModel?: StampModel | null;
}

/** A design PW-001 with a model attached, in a new temporary library. */
async function designWith(bytes: Uint8Array, options: DesignOptions = {}) {
  const folder = path.join(tempFolder(), 'library');
  const app = await startApp(folder, {
    importModel: options.importModel ?? realImport,
    stampModel: options.stampModel === undefined ? realStamp : options.stampModel,
  });
  running.push(app);
  expect((await command(app.app, 'createDesign', { code: 'PW-001', name: 'Pinwheel lamp' })).status).toBe(
    200,
  );
  expect((await attachRequest(app.app, 'PW-001', bytes)).status).toBe(200);
  const designFolder = path.join(folder, 'designs', 'PW-001-pinwheel-lamp');
  return {
    ...app,
    folder,
    designFolder,
    modelPath: path.join(designFolder, 'model', 'model.FCStd'),
    backups: path.join(designFolder, 'model', 'backup'),
    derived: path.join(designFolder, 'derived'),
  };
}
type Design = Awaited<ReturnType<typeof designWith>>;

async function post(app: RunningApp['app'], name: string, body: object) {
  const response = await command(app, name, { designCode: 'PW-001', ...body });
  const json: unknown = await response.json();
  return { status: response.status, json };
}
function okAs<T>(schema: z.ZodType<T>, result: { status: number; json: unknown }): T {
  expect(result.status, JSON.stringify(result.json)).toBe(200);
  return schema.parse(result.json);
}
const refusal = (result: { status: number; json: unknown }) => ({
  status: result.status,
  body: apiFailureSchema.parse(result.json),
});

const importModel = async (design: Design) =>
  okAs(importModelResponseSchema, await post(design.app, 'importModel', {}));

async function readOf(design: Design) {
  const response = await design.app.request('/api/designs/PW-001/reconciliation');
  expect(response.status).toBe(200);
  return reconciliationResponseSchema.parse(await response.json());
}
async function reconciled(design: Design) {
  const { reconciliation } = await readOf(design);
  if (reconciliation.status !== 'reconciled') throw new Error(`stopped: ${JSON.stringify(reconciliation)}`);
  return reconciliation;
}

const confirm = (design: Design, objectNames: readonly string[]) =>
  post(design.app, 'confirmUnlinkedSolids', { objectNames });

/** Code → object name of every part in the plan, from its stored geometry. */
function planParts(library: Library): Record<string, string> {
  const rows = library.db
    .select({ code: planObject.code, objectName: partGeometry.objectName })
    .from(planObject)
    .innerJoin(partGeometry, eq(partGeometry.id, planObject.id))
    .all();
  return Object.fromEntries(rows.map((r): [string, string] => [r.code, r.objectName]).sort());
}
const partCount = (library: Library) => library.db.select().from(planObject).all().length;
const counterOf = (library: Library) => library.db.select().from(codeCounter).all();
const designId = (library: Library) => findDesign(library.db, 'PW-001')?.id ?? '';

/** Every entry of the design's folder that is not the model, its backups or derived output. */
function strayFiles(design: Design): string[] {
  return readdirSync(design.designFolder, { recursive: true })
    .map(String)
    .filter((name) => /(^|\/)\.(crafter-stamp-|import-|upload-)/.test(name));
}

describe.skipIf(skipFreecad)('confirmUnlinkedSolids (V1.7)', { timeout: freecadTimeoutMs }, () => {
  test('pinwheel: six unlinked solids become P-001 to P-006 in the confirmed order; all unchanged after', async () => {
    const original = bytesOf(fixtures.pinwheel);
    const design = await designWith(original);
    await importModel(design);
    // What the screen shows before confirming: FreeCAD's types, and the codes in list order (D10).
    const read = await readOf(design);
    expect(read.nextPartCodes).toEqual(['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006']);
    if (read.reconciliation.status !== 'reconciled') throw new Error('stopped');
    expect(read.reconciliation.unlinked.map((u) => [u.objectName, u.typeId])).toEqual([
      ['Globe', 'Part::Sphere'],
      ['Plank1', 'Part::Box'],
      ['Plank2', 'Part::Box'],
      ['Plank3', 'Part::Box'],
      ['Plank4', 'Part::Box'],
      ['StoneBase', 'Part::Box'],
    ]);
    const importedBefore = read.lastImport.importedAt;
    expect(importedBefore).not.toBeNull();
    const order = ['StoneBase', 'Plank3', 'Globe', 'Plank1', 'Plank4', 'Plank2'];
    const body = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, order));
    expect(body.assigned).toEqual(order.map((objectName, i) => ({ objectName, code: code(i + 1) })));
    // The fixture carries no hints: every part on the wood layer, made, no material.
    expect(body.unmapped.filter((u) => u.field === 'material')).toEqual([]);
    expect(body.unmapped).toHaveLength(12);

    const after = await reconciled(design);
    expect(after.counts).toEqual({
      unchanged: 6,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 0,
      unlinked: 0,
      missing: 0,
      identicalGroups: 1,
    });
    expect(Object.fromEntries(after.unchanged.map((p) => [p.code, p.objectName]))).toEqual(
      Object.fromEntries(order.map((name, i) => [code(i + 1), name])),
    );
    // The import after the stamp is recorded with its own time.
    const afterRead = await readOf(design);
    expect(afterRead.nextPartCodes).toEqual([]);
    expect(Date.parse(afterRead.lastImport.importedAt ?? '')).toBeGreaterThanOrEqual(
      Date.parse(importedBefore ?? ''),
    );
    expect(planParts(design.library)).toEqual(
      Object.fromEntries(order.map((name, i) => [code(i + 1), name])),
    );

    // The model is the stamped file, imported; the old one is in model/backup/ byte for byte.
    expect(sha256Of(readFileSync(design.modelPath))).toBe(body.modelSha256);
    const detail = designDetailSchema.parse(await (await design.app.request('/api/designs/PW-001')).json());
    expect(detail.model.state).toBe('imported');
    expect(detail.draft?.modelSha256).toBe(body.modelSha256);
    expect(body.modelBackupPath).toMatch(
      /^designs\/PW-001-pinwheel-lamp\/model\/backup\/model\.\d{8}-\d{6}-\d{3}\.FCStd$/,
    );
    expect(sha256Of(readFileSync(path.join(design.folder, ...body.modelBackupPath.split('/'))))).toBe(
      sha256Of(original),
    );
    expect(readdirSync(design.backups)).toHaveLength(1);
    expect(strayFiles(design)).toEqual([]);

    // A second time: they are parts now, not unlinked.
    expect(refusal(await confirm(design, ['Globe']))).toMatchObject({
      status: 409,
      body: { reason: 'not-unlinked', issues: ['Globe'] },
    });
    expect(peekCodes(design.library.db, designId(design.library), 'part', 1)).toEqual(['P-007']);
  });

  test('each new part goes on the layer chosen for it (FR-31, FR-37); a solid with none on wood', async () => {
    const original = bytesOf(fixtures.pinwheel);
    const design = await designWith(original);
    await importModel(design);
    const order = ['StoneBase', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'Globe'];
    const counter = counterOf(design.library);

    // Refused before anything is written: a layer that is none of the six, a layer for a solid
    // not being confirmed, a code that is no lookup code.
    expect(
      refusal(
        await post(design.app, 'confirmUnlinkedSolids', {
          objectNames: order,
          layerCodes: { StoneBase: 'stone', Globe: 'glass' },
        }),
      ),
    ).toMatchObject({ status: 404, body: { reason: 'layer-not-found', issues: ['glass'] } });
    for (const layerCodes of [{ Box: 'stone' }, { Globe: 'Electrical' }]) {
      expect(
        (await post(design.app, 'confirmUnlinkedSolids', { objectNames: order, layerCodes })).status,
        JSON.stringify(layerCodes),
      ).toBe(400);
    }
    expect(sha256Of(readFileSync(design.modelPath))).toBe(sha256Of(original));
    expect(counterOf(design.library)).toEqual(counter);
    expect(partCount(design.library)).toBe(0);

    const body = okAs(
      confirmUnlinkedSolidsResponseSchema,
      await post(design.app, 'confirmUnlinkedSolids', {
        objectNames: order,
        layerCodes: { StoneBase: 'stone', Globe: 'electrical', Plank1: 'wood' },
      }),
    );
    // A chosen layer is not a hint that failed to map; the three planks with none still are.
    expect(body.unmapped.filter((u) => u.field === 'layer').map((u) => u.code)).toEqual([
      'P-003',
      'P-004',
      'P-005',
    ]);
    const parts = designPartsResponseSchema.parse(
      await (await design.app.request('/api/designs/PW-001/parts')).json(),
    ).parts;
    expect(parts.map((p) => [p.code, p.objectName, p.layerCode])).toEqual([
      ['P-001', 'StoneBase', 'stone'],
      ['P-002', 'Plank1', 'wood'],
      ['P-003', 'Plank2', 'wood'],
      ['P-004', 'Plank3', 'wood'],
      ['P-005', 'Plank4', 'wood'],
      ['P-006', 'Globe', 'electrical'],
    ]);
  });

  test('another confirmed order gives another assignment', async () => {
    const design = await designWith(bytesOf(fixtures.pinwheel));
    await importModel(design);
    const body = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, pinwheelSolids));
    expect(body.assigned.map((a) => [a.objectName, a.code])).toEqual(
      pinwheelSolids.map((name, i) => [name, code(i + 1)]),
    );
    expect(planParts(design.library)['P-001']).toBe('Globe');
  });

  test('a subset: the others stay unlinked, and the next confirmation continues the numbering', async () => {
    const design = await designWith(bytesOf(fixtures.pinwheel));
    await importModel(design);
    okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Plank2', 'Globe']));
    const first = await reconciled(design);
    expect(first.unchanged.map((p) => [p.code, p.objectName])).toEqual([
      ['P-001', 'Plank2'],
      ['P-002', 'Globe'],
    ]);
    expect(first.unlinked.map((u) => u.objectName)).toEqual(['Plank1', 'Plank3', 'Plank4', 'StoneBase']);
    const next = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['StoneBase']));
    expect(next.assigned).toEqual([{ objectName: 'StoneBase', code: 'P-003' }]);
    expect((await reconciled(design)).counts).toMatchObject({ unchanged: 3, unlinked: 3 });
    expect(readdirSync(design.backups)).toHaveLength(2);
  });

  test('a model that already carries IDs not yet adopted: new codes come after them', async () => {
    // The hex pendant with the canopy's ID cleared, imported against an empty plan: 27 to adopt
    // (P-001 to P-028 without P-007) and the canopy unlinked. Confirming it must not give P-001.
    const design = await designWith(await withIdsCleared(bytesOf(fixtures.hex), ['Canopy']));
    await importModel(design);
    const before = await reconciled(design);
    expect(before.counts).toMatchObject({ toAdopt: 27, unlinked: 1 });
    const body = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Canopy']));
    expect(body.assigned).toEqual([{ objectName: 'Canopy', code: 'P-029' }]);
    const after = await reconciled(design);
    expect(after.counts).toMatchObject({ toAdopt: 27, unchanged: 1, unlinked: 0 });
    // The hint on the canopy (layer wood, oak, kind "part" which maps to made, D15) was read
    // when it entered the plan: every hint mapped.
    expect(body.unmapped).toEqual([]);
  });
});

describe.skipIf(skipFreecad)('deletePart (V1.7)', { timeout: freecadTimeoutMs }, () => {
  test('hex pendant: a part still in the model loses its ID there, its object is unlinked, its code never returns', async () => {
    const design = await designWith(bytesOf(fixtures.hex));
    await importModel(design);
    okAs(adoptPartsResponseSchema, await post(design.app, 'adoptParts', { codes: hexCodes }));
    const body = okAs(deletePartResponseSchema, await post(design.app, 'deletePart', { code: 'P-028' }));
    expect(body).toMatchObject({ code: 'P-028', clearedObjectName: 'FeedCable' });
    expect(body.modelBackupPath).not.toBeNull();
    const after = await reconciled(design);
    expect(after.counts).toMatchObject({ unchanged: 27, unlinked: 1, missing: 0, toAdopt: 0 });
    expect(after.unlinked.map((u) => u.objectName)).toEqual(['FeedCable']);
    expect(planParts(design.library)['P-028']).toBeUndefined();

    const again = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['FeedCable']));
    expect(again.assigned).toEqual([{ objectName: 'FeedCable', code: 'P-029' }]);
    expect(refusal(await post(design.app, 'deletePart', { code: 'P-028' }))).toMatchObject({
      status: 404,
      body: { reason: 'part-not-found' },
    });
  });

  test('a leader of an identical group hands it to the next member by code before it goes (D22)', async () => {
    const design = await designWith(bytesOf(fixtures.hex));
    await importModel(design);
    okAs(adoptPartsResponseSchema, await post(design.app, 'adoptParts', { codes: hexCodes }));
    // P-003 and P-004 follow P-002 (guidelines 6.4); P-002 has a rough size.
    const ids = Object.fromEntries(
      design.library.db
        .select({ id: planObject.id, code: planObject.code })
        .from(planObject)
        .all()
        .map((r) => [r.code, r.id]),
    );
    const id = (code: string) => ids[code] ?? '';
    design.library.db
      .update(part)
      .set({ roughThicknessMm: 50, roughWidthMm: 65, roughLengthMm: 500 })
      .where(eq(part.id, id('P-002')))
      .run();
    for (const code of ['P-003', 'P-004']) {
      design.library.db
        .update(part)
        .set({ sameAsPartId: id('P-002'), kind: null, materialId: null })
        .where(eq(part.id, id(code)))
        .run();
    }
    const leaderBefore = design.library.db
      .select()
      .from(part)
      .where(eq(part.id, id('P-002')))
      .get();
    const body = okAs(deletePartResponseSchema, await post(design.app, 'deletePart', { code: 'P-002' }));
    expect(body.clearedObjectName).toBe('Segment2');
    expect(partCount(design.library)).toBe(27);
    const rowOf = (code: string) =>
      design.library.db
        .select()
        .from(part)
        .where(eq(part.id, id(code)))
        .get();
    expect(rowOf('P-003')).toMatchObject({
      sameAsPartId: null,
      kind: 'made',
      materialId: leaderBefore?.materialId,
      roughThicknessMm: 50,
      roughWidthMm: 65,
      roughLengthMm: 500,
      isStandingAlone: false,
    });
    expect(rowOf('P-004')).toMatchObject({ sameAsPartId: id('P-003'), kind: null });
    // A follower itself may go, and nothing else moves.
    okAs(deletePartResponseSchema, await post(design.app, 'deletePart', { code: 'P-004' }));
    expect(partCount(design.library)).toBe(26);
  });

  test('a part missing from the model: only the record goes, the model is not written, the code never returns', async () => {
    const design = await designWith(bytesOf(fixtures.pinwheel));
    await importModel(design);
    okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, pinwheelSolids));
    writeFileSync(design.modelPath, await withIdsCleared(bytesOf(design.modelPath), ['StoneBase']));
    await importModel(design);
    expect((await reconciled(design)).missing.map((m) => m.code)).toEqual(['P-006']);
    const modelBefore = sha256Of(readFileSync(design.modelPath));
    const body = okAs(deletePartResponseSchema, await post(design.app, 'deletePart', { code: 'P-006' }));
    expect(body).toEqual({
      ok: true,
      designCode: 'PW-001',
      code: 'P-006',
      clearedObjectName: null,
      modelSha256: null,
      modelBackupPath: null,
    });
    expect(sha256Of(readFileSync(design.modelPath))).toBe(modelBefore);
    const after = await reconciled(design);
    expect(after.counts).toMatchObject({ unchanged: 5, missing: 0, unlinked: 1 });
    const again = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['StoneBase']));
    expect(again.assigned).toEqual([{ objectName: 'StoneBase', code: 'P-007' }]);
  });
});

describe.skipIf(skipFreecad)('reassignPart (V1.7)', { timeout: freecadTimeoutMs }, () => {
  test('missing parts take unlinked solids, suggested or not; the record stays, the geometry is the new one', async () => {
    const design = await designWith(bytesOf(fixtures.pinwheel));
    await importModel(design);
    okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, pinwheelSolids));
    const idsBefore = design.library.db.select().from(planObject).all();
    // The owner's FreeCAD loses two IDs (a rebuilt piece): made with the stamp job on a copy.
    writeFileSync(design.modelPath, await withIdsCleared(bytesOf(design.modelPath), ['Globe', 'Plank2']));
    await importModel(design);
    const broken = await reconciled(design);
    expect(broken.missing).toEqual([
      {
        code: 'P-001',
        lastObjectName: 'Globe',
        lastLabel: expect.any(String) as unknown,
        lastFinishedSize: expect.objectContaining({ sizesMm: [220, 220, 220] }) as unknown,
        suggestedSolids: ['Globe'],
      },
      {
        code: 'P-003',
        lastObjectName: 'Plank2',
        lastLabel: expect.any(String) as unknown,
        lastFinishedSize: expect.objectContaining({ sizesMm: [22, 140, 1400] }) as unknown,
        suggestedSolids: ['Plank2'],
      },
    ]);

    // D9: the suggestion is only a suggestion. P-001 (the globe) takes Plank2, then P-003 the globe.
    const first = okAs(
      reassignPartResponseSchema,
      await post(design.app, 'reassignPart', { code: 'P-001', objectName: 'Plank2' }),
    );
    expect(first).toMatchObject({ code: 'P-001', objectName: 'Plank2' });
    const between = await reconciled(design);
    expect(between.missing.map((m) => m.code)).toEqual(['P-003']);
    expect(between.unlinked.map((u) => u.objectName)).toEqual(['Globe']);
    expect(between.unchanged.find((p) => p.code === 'P-001')?.objectName).toBe('Plank2');
    okAs(
      reassignPartResponseSchema,
      await post(design.app, 'reassignPart', { code: 'P-003', objectName: 'Globe' }),
    );

    const after = await reconciled(design);
    expect(after.counts).toMatchObject({ unchanged: 6, missing: 0, unlinked: 0, shapeChanged: 0, moved: 0 });
    expect(planParts(design.library)).toMatchObject({ 'P-001': 'Plank2', 'P-003': 'Globe' });
    // The same records: no row was replaced.
    expect(design.library.db.select().from(planObject).all()).toEqual(idsBefore);
  });

  test('refused: an unknown part, a part in the model, an object that is not unlinked', async () => {
    const design = await designWith(bytesOf(fixtures.pinwheel));
    await importModel(design);
    okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Globe']));
    expect(
      refusal(await post(design.app, 'reassignPart', { code: 'P-009', objectName: 'Plank1' })),
    ).toMatchObject({
      status: 404,
      body: { reason: 'part-not-found' },
    });
    expect(
      refusal(await post(design.app, 'reassignPart', { code: 'P-001', objectName: 'Plank1' })),
    ).toMatchObject({
      status: 409,
      body: { reason: 'not-missing' },
    });
    // P-001 missing: only an unlinked solid of the last import may take it.
    writeFileSync(design.modelPath, await withIdsCleared(bytesOf(design.modelPath), ['Globe']));
    await importModel(design);
    expect((await reconciled(design)).missing.map((m) => m.code)).toEqual(['P-001']);
    expect(
      refusal(await post(design.app, 'reassignPart', { code: 'P-001', objectName: 'Nothing' })),
    ).toMatchObject({
      status: 409,
      body: { reason: 'not-unlinked', issues: ['Nothing'] },
    });
    expect(readdirSync(design.backups)).toHaveLength(1);
  });
});

describe.skipIf(skipFreecad)('resolveDuplicateId (V1.7)', { timeout: freecadTimeoutMs }, () => {
  test('two duplicated IDs: each call settles one, the import stays stopped until both are', async () => {
    const design = await designWith(
      await variantOf(bytesOf(fixtures.hex), [
        { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
        { op: 'set-crafter-id', objectName: 'Profile2', crafterId: 'P-008' },
      ]),
    );
    expect((await post(design.app, 'importModel', {})).status).toBe(422);
    const stopped = await readOf(design);
    expect(stopped.reconciliation).toEqual({
      status: 'stopped',
      duplicateIds: [
        { crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] },
        { crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] },
      ],
    });
    expect(stopped.modelCheck).toBeNull();
    // Nothing else can be settled meanwhile.
    expect(refusal(await confirm(design, ['Segment2']))).toMatchObject({
      status: 409,
      body: { reason: 'import-stopped' },
    });
    // Refused: a code that is not duplicated, an object that does not carry it.
    expect(
      refusal(
        await post(design.app, 'resolveDuplicateId', { crafterId: 'P-003', keepObjectName: 'Segment3' }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'not-duplicated' },
    });
    expect(
      refusal(
        await post(design.app, 'resolveDuplicateId', { crafterId: 'P-001', keepObjectName: 'Segment3' }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'not-duplicated' },
    });

    const first = okAs(
      resolveDuplicateIdResponseSchema,
      await post(design.app, 'resolveDuplicateId', { crafterId: 'P-001', keepObjectName: 'Segment1' }),
    );
    expect(first).toMatchObject({
      keptObjectName: 'Segment1',
      clearedObjectNames: ['Segment2'],
      remainingDuplicates: [{ crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] }],
    });
    expect((await readOf(design)).reconciliation).toEqual({
      status: 'stopped',
      duplicateIds: [{ crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] }],
    });

    // The owner keeps the copy this time: the code stays on Profile2.
    const second = okAs(
      resolveDuplicateIdResponseSchema,
      await post(design.app, 'resolveDuplicateId', { crafterId: 'P-008', keepObjectName: 'Profile2' }),
    );
    expect(second).toMatchObject({ clearedObjectNames: ['Profile1'], remainingDuplicates: [] });
    const settled = await readOf(design);
    expect(settled.modelState).toBe('imported');
    if (settled.reconciliation.status !== 'reconciled') throw new Error('still stopped');
    expect(settled.reconciliation.counts).toMatchObject({ toAdopt: 26, unlinked: 2 });
    expect(settled.reconciliation.unlinked.map((u) => u.objectName)).toEqual(['Profile1', 'Segment2']);
    expect(settled.reconciliation.toAdopt.find((p) => p.code === 'P-008')?.objectName).toBe('Profile2');
    expect(readdirSync(design.backups)).toHaveLength(2);

    expect(
      refusal(
        await post(design.app, 'resolveDuplicateId', { crafterId: 'P-008', keepObjectName: 'Profile2' }),
      ),
    ).toMatchObject({
      status: 409,
      body: { reason: 'import-not-stopped' },
    });
  });
});

describe.skipIf(skipFreecad)(
  'D11: the plan takes note of new geometry at the next import of a changed model',
  { timeout: freecadTimeoutMs },
  () => {
    test('a change shows for exactly one import of changed bytes; a stamp neither shows nor hides one', async () => {
      const hex = bytesOf(fixtures.hex);
      const design = await designWith(hex);
      await importModel(design);
      okAs(adoptPartsResponseSchema, await post(design.app, 'adoptParts', { codes: hexCodes }));

      // Change 1: the ring widened. 23 reshaped, 3 moved.
      const wide = await variantOf(hex, [{ op: 'set-parameter', alias: 'ring_af', expression: '800 mm' }]);
      writeFileSync(design.modelPath, wide);
      await importModel(design);
      const first = await reconciled(design);
      expect(first.counts).toMatchObject({ shapeChanged: 23, moved: 3, unchanged: 2 });

      // The same bytes again: nothing written, the change still shown.
      expect((await importModel(design)).isModelUnchanged).toBe(true);
      expect((await reconciled(design)).counts).toMatchObject({ shapeChanged: 23, moved: 3, unchanged: 2 });

      // Change 2, on top of change 1: only the driver. The ring is no longer reported.
      const shorter = await variantOf(hex, [
        { op: 'set-parameter', alias: 'ring_af', expression: '800 mm' },
        { op: 'set-parameter', alias: 'driver_l', expression: '140 mm' },
      ]);
      writeFileSync(design.modelPath, shorter);
      await importModel(design);
      const second = await reconciled(design);
      expect(second.shapeChanged.map((p) => p.code)).toEqual(['P-021']);
      expect(second.moved).toEqual([]);
      expect(second.counts.unchanged).toBe(27);

      // A stamp and its own import: the pending change stays shown, nothing else appears.
      okAs(deletePartResponseSchema, await post(design.app, 'deletePart', { code: 'P-028' }));
      const afterDelete = await reconciled(design);
      expect(afterDelete.shapeChanged.map((p) => p.code)).toEqual(['P-021']);
      expect(afterDelete.moved).toEqual([]);
      expect(afterDelete.counts).toMatchObject({ unchanged: 26, unlinked: 1 });
      okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['FeedCable']));
      const afterConfirm = await reconciled(design);
      expect(afterConfirm.shapeChanged.map((p) => p.code)).toEqual(['P-021']);
      expect(afterConfirm.counts).toMatchObject({ unchanged: 27, unlinked: 0, moved: 0 });

      // The next import of changed bytes after the stamps: only what changed since then.
      const back = await variantOf(bytesOf(design.modelPath), [
        { op: 'set-parameter', alias: 'driver_l', expression: '150 mm' },
      ]);
      writeFileSync(design.modelPath, back);
      await importModel(design);
      const third = await reconciled(design);
      expect(third.shapeChanged.map((p) => p.code)).toEqual(['P-021']);
      const driver = third.shapeChanged[0];
      expect(driver?.before?.sizesMm[2]).toBeCloseTo(140, 3);
      expect(driver?.after?.sizesMm[2]).toBeCloseTo(150, 3);
      expect(third.counts).toMatchObject({ unchanged: 27, moved: 0 });
    });
  },
);

describe.skipIf(skipFreecad)(
  'D11: a part missing from the previous import keeps its stored geometry',
  { timeout: freecadTimeoutMs },
  () => {
    test('missing across two imports of changed bytes, then found again: unchanged against what it had', async () => {
      const design = await designWith(bytesOf(fixtures.pinwheel));
      await importModel(design);
      okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, pinwheelSolids));
      const stored = () =>
        design.library.db
          .select()
          .from(partGeometry)
          .innerJoin(planObject, eq(planObject.id, partGeometry.id))
          .where(eq(planObject.code, 'P-006'))
          .get()?.part_geometry;
      const before = stored();
      const withId = bytesOf(design.modelPath);
      // The owner loses StoneBase's ID; then saves another, unrelated change.
      const lost = await withIdsCleared(withId, ['StoneBase']);
      writeFileSync(design.modelPath, lost);
      await importModel(design);
      writeFileSync(design.modelPath, await variantOf(lost, []));
      await importModel(design);
      expect((await reconciled(design)).missing.map((m) => m.code)).toEqual(['P-006']);
      // Both imports rolled the others forward; P-006 was in neither and kept what it had.
      expect({ ...stored(), recordedAt: '' }).toEqual({ ...before, recordedAt: '' });
      // The ID comes back (the owner reverts to the stamped file): found, and unchanged.
      writeFileSync(design.modelPath, withId);
      await importModel(design);
      expect((await reconciled(design)).counts).toMatchObject({
        unchanged: 6,
        missing: 0,
        shapeChanged: 0,
        moved: 0,
      });
    });
  },
);

describe.skipIf(skipFreecad)(
  'every refusal leaves the model and the plan as they were',
  { timeout: freecadTimeoutMs },
  () => {
    test('wrong state: no model, not imported, malformed requests', async () => {
      const folder = path.join(tempFolder(), 'library');
      const app = await startApp(folder, { importModel: realImport, stampModel: realStamp });
      running.push(app);
      await command(app.app, 'createDesign', { code: 'PW-001', name: 'Pinwheel lamp' });
      expect(refusal(await post(app.app, 'confirmUnlinkedSolids', { objectNames: ['Globe'] }))).toMatchObject(
        {
          status: 409,
          body: { reason: 'no-model' },
        },
      );
      await attachRequest(app.app, 'PW-001', bytesOf(fixtures.pinwheel));
      for (const [name, body] of [
        ['confirmUnlinkedSolids', { objectNames: ['Globe'] }],
        ['reassignPart', { code: 'P-001', objectName: 'Globe' }],
        ['deletePart', { code: 'P-001' }],
      ] as const) {
        expect(refusal(await post(app.app, name, body)), name).toMatchObject({
          status: 409,
          body: { reason: 'not-imported' },
        });
      }
      expect(
        refusal(await post(app.app, 'resolveDuplicateId', { crafterId: 'P-001', keepObjectName: 'Globe' })),
      ).toMatchObject({
        status: 409,
        body: { reason: 'import-not-stopped' },
      });
      for (const body of [{ objectNames: [] }, { objectNames: ['Globe', 'Globe'] }, { objectNames: [''] }]) {
        expect((await post(app.app, 'confirmUnlinkedSolids', body)).status).toBe(400);
      }
      expect((await post(app.app, 'deletePart', { code: 'Globe' })).status).toBe(400);
      expect((await command(app.app, 'deletePart', { designCode: 'XX-404', code: 'P-001' })).status).toBe(
        404,
      );
    });

    test('an unknown object; the model edited between the import and the command', async () => {
      const design = await designWith(bytesOf(fixtures.pinwheel));
      await importModel(design);
      expect(refusal(await confirm(design, ['Globe', 'Nothing']))).toMatchObject({
        status: 409,
        body: { reason: 'not-unlinked', issues: ['Nothing'] },
      });
      // Saved again in FreeCAD after the import: every command refuses before the stamp.
      const edited = await variantOf(bytesOf(fixtures.pinwheel), []);
      writeFileSync(design.modelPath, edited);
      for (const [name, body] of [
        ['confirmUnlinkedSolids', { objectNames: ['Globe'] }],
        ['reassignPart', { code: 'P-001', objectName: 'Globe' }],
        ['deletePart', { code: 'P-001' }],
      ] as const) {
        expect(refusal(await post(design.app, name, body)), name).toMatchObject({
          status: 409,
          body: { reason: 'model-changed-since-import' },
        });
      }
      expect(sha256Of(readFileSync(design.modelPath))).toBe(sha256Of(edited));
      expect(existsSync(design.backups)).toBe(false);
      expect(partCount(design.library)).toBe(0);
    });

    test("the model edited after the command's checks reaches the client as the stamp's own refusal", async () => {
      const edited = await variantOf(bytesOf(fixtures.pinwheel), []);
      const design = await designWith(bytesOf(fixtures.pinwheel), {
        // A save in FreeCAD between the command's checks and the stamp.
        stampModel: (input: StampInput) => {
          writeFileSync(input.modelPath, edited);
          return realStamp(input);
        },
      });
      await importModel(design);
      expect(refusal(await confirm(design, ['Globe']))).toMatchObject({
        status: 422,
        body: { reason: 'stamp-failed', stampReason: 'model-changed' },
      });
      expect(sha256Of(readFileSync(design.modelPath))).toBe(sha256Of(edited));
      expect(existsSync(design.backups)).toBe(false);
      expect(counterOf(design.library)).toEqual([]);
    });

    test('a released revision: refused by the command layer, and by the triggers when that is bypassed', async () => {
      const design = await designWith(bytesOf(fixtures.pinwheel));
      await importModel(design);
      okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Globe']));
      design.library.db
        .update(revision)
        .set({ status: 'released', releasedAt: '2026-12-24T16:00:00.000Z', snapshotSha256: 'b'.repeat(64) })
        .run();
      const modelBefore = sha256Of(readFileSync(design.modelPath));
      for (const [name, body] of [
        ['confirmUnlinkedSolids', { objectNames: ['Plank1'] }],
        ['reassignPart', { code: 'P-001', objectName: 'Plank1' }],
        ['deletePart', { code: 'P-001' }],
        ['resolveDuplicateId', { crafterId: 'P-001', keepObjectName: 'Globe' }],
      ] as const) {
        expect(refusal(await post(design.app, name, body)), name).toMatchObject({
          status: 409,
          body: { reason: 'revision-not-draft' },
        });
      }
      expect(sha256Of(readFileSync(design.modelPath))).toBe(modelBefore);
      const partId = design.library.db.select().from(planObject).all()[0]?.id ?? '';
      const caught = (write: () => void) => {
        try {
          write();
        } catch (error) {
          return databaseRefusalOf(error);
        }
        return null;
      };
      expect(
        caught(() => {
          deletePartRecord(design.library.db, partId);
        }),
      ).toEqual({
        reason: 'revision_not_draft',
        table: 'plan_object',
      });
      const geometry = geometrySchema.parse(
        JSON.parse(readFileSync(path.join(design.derived, 'geometry.json'), 'utf8')),
      );
      const globe = geometry.parts[0];
      if (globe === undefined) throw new Error('no part');
      expect(
        caught(() => {
          storePartGeometry(design.library.db, partGeometryValues(partId, globe, new Date()));
        }),
      ).toEqual({
        reason: 'revision_not_draft',
        table: 'part_geometry',
      });
    });

    test('a library whose models must not be written: every command that would stamp is refused', async () => {
      const design = await designWith(bytesOf(fixtures.pinwheel), { stampModel: null });
      await importModel(design);
      expect(refusal(await confirm(design, ['Globe']))).toMatchObject({
        status: 403,
        body: { reason: 'stamping-disabled' },
      });
      expect(existsSync(design.backups)).toBe(false);
      expect(counterOf(design.library)).toEqual([]);
    });
  },
);

describe.skipIf(skipFreecad)(
  'one model-writing command at a time per design',
  { timeout: freecadTimeoutMs },
  () => {
    test('while a command runs, another command, an import, an attach and an adoption are refused', async () => {
      const gate = Promise.withResolvers<undefined>();
      const inStamp = Promise.withResolvers<undefined>();
      const design = await designWith(bytesOf(fixtures.pinwheel), {
        stampModel: async (input) => {
          inStamp.resolve(undefined);
          await gate.promise;
          return realStamp(input);
        },
      });
      await importModel(design);
      const first = confirm(design, ['Globe']);
      await inStamp.promise;
      expect(refusal(await confirm(design, ['Plank1']))).toMatchObject({
        status: 409,
        body: { reason: 'design-busy' },
      });
      expect(refusal(await post(design.app, 'deletePart', { code: 'P-001' }))).toMatchObject({
        status: 409,
        body: { reason: 'design-busy' },
      });
      expect(refusal(await post(design.app, 'importModel', {}))).toMatchObject({
        status: 409,
        body: { reason: 'design-busy' },
      });
      expect(refusal(await post(design.app, 'adoptParts', { codes: ['P-001'] }))).toMatchObject({
        status: 409,
        body: { reason: 'design-busy' },
      });
      const attach = await attachRequest(design.app, 'PW-001', bytesOf(fixtures.hex));
      expect(refusal({ status: attach.status, json: await attach.json() })).toMatchObject({
        status: 409,
        body: { reason: 'design-busy' },
      });
      gate.resolve(undefined);
      okAs(confirmUnlinkedSolidsResponseSchema, await first);
      // Held no longer.
      okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Plank1']));
    });

    test('while an import runs, a command is refused', async () => {
      const gate = Promise.withResolvers<undefined>();
      let calls = 0;
      const design = await designWith(bytesOf(fixtures.pinwheel), {
        importModel: async (input: ImportInput) => {
          calls += 1;
          if (calls === 2) await gate.promise;
          return realImport(input);
        },
      });
      await importModel(design);
      const second = post(design.app, 'importModel', {});
      await vi.waitFor(() => {
        expect(design.modelImports.isImporting(designId(design.library))).toBe(true);
      });
      expect(refusal(await confirm(design, ['Globe']))).toMatchObject({
        status: 409,
        body: { reason: 'import-running' },
      });
      gate.resolve(undefined);
      expect((await second).status).toBe(200);
    });
  },
);

describe.skipIf(skipFreecad)(
  'confirmUnlinkedSolids at each point of failure',
  { timeout: freecadTimeoutMs },
  () => {
    test('the stamp fails: the model is byte-identical, nothing is recorded, no code is used up', async () => {
      let failNext = true;
      const design = await designWith(bytesOf(fixtures.pinwheel), {
        // A real failure of the bridge: the stamp job killed at its timeout.
        stampModel: (input) => realStamp(failNext ? { ...input, timeoutMs: 1 } : input),
      });
      await importModel(design);
      const failed = refusal(await confirm(design, ['Plank1', 'Globe']));
      expect(failed).toMatchObject({ status: 502, body: { reason: 'stamp-failed', stampReason: 'timeout' } });
      expect(sha256Of(readFileSync(design.modelPath))).toBe(sha256Of(bytesOf(fixtures.pinwheel)));
      expect(existsSync(design.backups)).toBe(false);
      expect(strayFiles(design)).toEqual([]);
      expect(partCount(design.library)).toBe(0);
      expect(counterOf(design.library)).toEqual([]);
      failNext = false;
      const body = okAs(confirmUnlinkedSolidsResponseSchema, await confirm(design, ['Plank1', 'Globe']));
      expect(body.assigned.map((a) => a.code)).toEqual(['P-001', 'P-002']);
    });

    test('the import after the stamp fails: the model holds the codes, the plan does not; the next import lists them to adopt', async () => {
      let calls = 0;
      const design = await designWith(bytesOf(fixtures.pinwheel), {
        // The second import, the command's own, is killed at its timeout.
        importModel: (input) => {
          calls += 1;
          return realImport(calls === 2 ? { ...input, timeoutMs: 1 } : input);
        },
      });
      await importModel(design);
      const derivedBefore = sha256Of(readFileSync(path.join(design.derived, 'geometry.json')));
      const failed = refusal(await confirm(design, ['Plank3', 'Globe']));
      expect(failed).toMatchObject({
        status: 502,
        body: { reason: 'import-failed', bridgeReason: 'timeout' },
      });
      expect(failed.body.message).toMatch(/P-001 to P-002 were stamped into the model.*listed to adopt/);
      // The plan: unchanged, and honest about it.
      expect(partCount(design.library)).toBe(0);
      expect(counterOf(design.library)).toEqual([]);
      expect(sha256Of(readFileSync(path.join(design.derived, 'geometry.json')))).toBe(derivedBefore);
      const stale = await readOf(design);
      expect(stale.modelState).toBe('changed-since-import');
      expect(strayFiles(design)).toEqual([]);

      // Settled by importing and adopting: the same parts the confirmation would have recorded.
      await importModel(design);
      const shown = await reconciled(design);
      expect(shown.toAdopt.map((p) => [p.code, p.objectName])).toEqual([
        ['P-001', 'Plank3'],
        ['P-002', 'Globe'],
      ]);
      expect(shown.unlinked).toHaveLength(4);
      okAs(adoptPartsResponseSchema, await post(design.app, 'adoptParts', { codes: ['P-001', 'P-002'] }));
      expect(planParts(design.library)).toEqual({ 'P-001': 'Plank3', 'P-002': 'Globe' });
      expect(peekCodes(design.library.db, designId(design.library), 'part', 1)).toEqual(['P-003']);
    });

    test('the database write fails: rolled back, derived/ untouched; the next import lists the codes to adopt', async () => {
      const design = await designWith(bytesOf(fixtures.pinwheel));
      await importModel(design);
      const derivedBefore = readdirSync(design.derived)
        .sort()
        .map((name) => [name, sha256Of(readFileSync(path.join(design.derived, name)))]);
      const revisionBefore = design.library.db.select().from(revision).all();
      // A database that refuses the write, as a full disk would.
      design.library.sqlite.exec(
        "CREATE TEMP TRIGGER fail_part_geometry BEFORE INSERT ON part_geometry BEGIN SELECT RAISE(ABORT, 'disk full (test)'); END",
      );
      const failed = refusal(await confirm(design, ['Globe']));
      design.library.sqlite.exec('DROP TRIGGER fail_part_geometry');
      expect(failed).toMatchObject({ status: 500, body: { reason: 'internal' } });
      expect(failed.body.message).toMatch(
        /P-001 was stamped into the model.*disk full \(test\).*listed to adopt/,
      );
      expect(partCount(design.library)).toBe(0);
      expect(counterOf(design.library)).toEqual([]);
      expect(design.library.db.select().from(revision).all()).toEqual(revisionBefore);
      expect(
        readdirSync(design.derived)
          .sort()
          .map((name) => [name, sha256Of(readFileSync(path.join(design.derived, name)))]),
      ).toEqual(derivedBefore);
      expect(strayFiles(design)).toEqual([]);

      await importModel(design);
      const shown = await reconciled(design);
      expect(shown.toAdopt.map((p) => [p.code, p.objectName])).toEqual([['P-001', 'Globe']]);
    });
  },
);

describe.skipIf(skipFreecad)(
  'the reconciliation read carries the "check my model" list (V1.5 findings)',
  { timeout: freecadTimeoutMs },
  () => {
    const expected = (file: string) =>
      z
        .object({ unsupportedObjects: z.array(z.unknown()), conventionFindings: z.array(z.unknown()) })
        .parse(JSON.parse(readFileSync(file.replace(/\.FCStd$/, '.expected.json'), 'utf8')));

    test.each([
      ['repeats', fixtures.repeats],
      ['conventions', fixtures.conventions],
    ])('%s: unsupported objects and convention findings as the bridge reports them', async (_name, file) => {
      const design = await designWith(bytesOf(file));
      await importModel(design);
      const { modelCheck } = await readOf(design);
      const want = expected(file);
      expect(modelCheck?.unsupportedObjects).toEqual(want.unsupportedObjects);
      expect(modelCheck?.conventionFindings).toEqual(want.conventionFindings);
      expect(want.unsupportedObjects.length + want.conventionFindings.length).toBeGreaterThan(0);
    });
  },
);

// These run last, and also when the FreeCAD tests are skipped.
describe('after the command suite', () => {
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
