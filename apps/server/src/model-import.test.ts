// Roadmap V1.2 with a stand-in for the bridge: what `importModel` keeps, what it refuses, and
// every typed bridge failure reaching the client as itself. The same command against the real
// FreeCAD is in freecad.test.ts.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createBridge, type Geometry, type ImportFailure, type ImportOutcome } from '@crafter/bridge';
import { databaseRefusalOf, eq, parameter, revision } from '@crafter/schema';
import {
  apiFailureSchema,
  bridgeImportFailureReasons,
  designDetailSchema,
  importModelResponseSchema,
  reconciliationResponseSchema,
} from '@crafter/schema/api';
import { afterEach, describe, expect, test } from 'vitest';
import { sha256Of } from './design-files.ts';
import { findDesign } from './designs.ts';
import { importStopSchema, recordImport, type ImportModel } from './model-import.ts';
import {
  attachRequest,
  command,
  hexPendantBytes,
  manualClock,
  removeTempFolders,
  startApp,
  tempFolder,
  type RunningApp,
  type StartAppOptions,
} from './test-support.ts';
import { zipOf } from './zip-for-tests.ts';

const running: RunningApp[] = [];
afterEach(() => {
  for (const app of running.splice(0)) app.close();
  removeTempFolders();
});

const diagnostics = { pid: null, exitCode: null, signal: null, wallMs: 0, logPath: null };
type GeometryParameter = Geometry['parameters'][number];

/** A `geometry.json` for the model at `modelPath`, as the bridge would write it. */
function geometryFor(modelPath: string, parameters: GeometryParameter[]): Geometry {
  return {
    schemaVersion: 2,
    model: {
      sha256: sha256Of(readFileSync(modelPath)),
      fileName: 'model.FCStd',
      documentName: 'model',
      objectCount: 0,
    },
    freecad: { version: ['26', '3', '0', '20261203 (Git shallow)'], majorMinor: '26.3' },
    mesh: { file: 'parts.glb', linearDeflectionMm: 0.1, nodeCount: 0 },
    parts: [],
    unlinkedSolids: [],
    helperCount: 0,
    staleObjectNames: [],
    parameters,
    unsupportedObjects: [],
    conventionFindings: [],
  };
}

const cell = (alias: string, value: number | null, unit: string | null): GeometryParameter => ({
  alias,
  cell: 'B1',
  value,
  unit,
  comment: null,
});

/** A stand-in bridge that writes `geometry.json` and `parts.glb` and succeeds. */
function standIn(parameters: () => GeometryParameter[]) {
  const calls: string[] = [];
  const importModel: ImportModel = async (input) => {
    calls.push(input.modelPath);
    await Promise.resolve();
    const { mkdirSync } = await import('node:fs');
    mkdirSync(input.outputDir, { recursive: true });
    const geometry = geometryFor(input.modelPath, parameters());
    const geometryPath = path.join(input.outputDir, 'geometry.json');
    const glbPath = path.join(input.outputDir, 'parts.glb');
    writeFileSync(geometryPath, JSON.stringify(geometry));
    writeFileSync(glbPath, 'glTF');
    return {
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
        partCount: 0,
        unlinkedCount: 0,
        unsupportedCount: 0,
        findingCount: 0,
        timingsMs: {},
      },
      diagnostics,
    } satisfies ImportOutcome;
  };
  return { calls, importModel };
}

async function designWithModel(options: StartAppOptions, bytes = hexPendantBytes()) {
  const folder = path.join(tempFolder(), 'library');
  const app = await startApp(folder, options);
  running.push(app);
  await command(app.app, 'createDesign', { code: 'HX-001', name: 'Hex pendant' });
  await attachRequest(app.app, 'HX-001', bytes);
  const designFolder = path.join(folder, 'designs', 'HX-001-hex-pendant');
  return { ...app, folder, designFolder, modelPath: path.join(designFolder, 'model', 'model.FCStd') };
}

const importRequest = (app: RunningApp['app']) => command(app, 'importModel', { designCode: 'HX-001' });

async function failureOf(response: Response) {
  return { status: response.status, body: apiFailureSchema.parse(await response.json()) };
}

const detailOf = async (app: RunningApp['app']) =>
  designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());

describe('importModel', () => {
  test('sets the hash and FreeCAD version, keeps the parameters, moves the files into derived/', async () => {
    const bridge = standIn(() => [
      cell('ring_af', 700, 'mm'),
      cell('angle', 30, 'deg'),
      cell('fingers', 5, null),
    ]);
    const { app, designFolder, modelPath } = await designWithModel({ importModel: bridge.importModel });
    const response = await importRequest(app);
    expect(response.status).toBe(200);
    const body = importModelResponseSchema.parse(await response.json());
    const sha = sha256Of(readFileSync(modelPath));
    expect(body).toMatchObject({ designCode: 'HX-001', modelSha256: sha, freecadVersion: '26.3.0' });
    expect(body.parameterChanges.map((change) => change.name)).toEqual(['ring_af', 'angle', 'fingers']);
    expect(readdirSync(path.join(designFolder, 'derived')).sort()).toEqual(['geometry.json', 'parts.glb']);

    const detail = await detailOf(app);
    expect(detail.model.state).toBe('imported');
    expect(detail.draft).toMatchObject({ modelSha256: sha, freecadVersion: '26.3.0' });
    expect(detail.parameters).toEqual([
      { name: 'angle', value: 30, unit: 'deg', comment: null },
      { name: 'fingers', value: 5, unit: null, comment: null },
      { name: 'ring_af', value: 700, unit: 'mm', comment: null },
    ]);
  });

  test('a model saved again in FreeCAD: the state says so, and the import reports what changed', async () => {
    let parameters = [cell('ring_af', 700, 'mm'), cell('drop', 600, 'mm'), cell('old', 1, null)];
    const bridge = standIn(() => parameters);
    const { app, library, modelPath } = await designWithModel({ importModel: bridge.importModel });
    await importRequest(app);
    const oldRowIds = library.db.select({ id: parameter.id }).from(parameter).all();

    // FreeCAD saves the working model in place: other bytes, same file.
    writeFileSync(modelPath, zipOf([{ name: 'Document.xml', text: '<Document changed="1"/>' }]));
    expect((await detailOf(app)).model.state).toBe('changed-since-import');
    parameters = [cell('ring_af', 800, 'mm'), cell('drop', 600, 'mm'), cell('new', 2, 'deg')];
    const body = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(body.isModelUnchanged).toBe(false);
    expect(body.parameterChanges).toEqual([
      { name: 'ring_af', before: { value: 700, unit: 'mm' }, after: { value: 800, unit: 'mm' } },
      { name: 'new', before: null, after: { value: 2, unit: 'deg' } },
      { name: 'old', before: { value: 1, unit: null }, after: null },
    ]);
    const detail = await detailOf(app);
    expect(detail.model.state).toBe('imported');
    expect(detail.draft?.modelSha256).toBe(sha256Of(readFileSync(modelPath)));
    const newRowIds = library.db.select({ id: parameter.id }).from(parameter).all();
    expect(newRowIds.some((row) => oldRowIds.some((old) => old.id === row.id))).toBe(false);
  });

  test('a new file attached: its first import says which parameters changed since the last import of the file it replaced', async () => {
    let parameters = [cell('ring_af', 700, 'mm'), cell('drop', 600, 'mm'), cell('old', 1, null)];
    const bridge = standIn(() => parameters);
    const { app, designFolder } = await designWithModel({ importModel: bridge.importModel });
    await importRequest(app);
    const fileOf = (text: string) => zipOf([{ name: 'Document.xml', text }]);

    // Attaching deletes the parameter rows and derived/, and keeps only what the next import needs.
    expect((await attachRequest(app, 'HX-001', fileOf('<Document second="1"/>'))).status).toBe(200);
    expect(readdirSync(path.join(designFolder, 'derived'))).toEqual(['parameters-before-attach.json']);
    parameters = [cell('ring_af', 800, 'mm'), cell('drop', 600, 'mm'), cell('new', 2, 'deg')];
    const body = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(body.parameterChanges).toEqual([
      { name: 'ring_af', before: { value: 700, unit: 'mm' }, after: { value: 800, unit: 'mm' } },
      { name: 'new', before: null, after: { value: 2, unit: 'deg' } },
      { name: 'old', before: { value: 1, unit: null }, after: null },
    ]);
    // Recorded: the kept parameters are gone; derived/ is the import's alone again.
    expect(readdirSync(path.join(designFolder, 'derived')).sort()).toEqual(['geometry.json', 'parts.glb']);

    // Two files attached in a row before an import: the third's import compares with the second's.
    expect((await attachRequest(app, 'HX-001', fileOf('<Document third="1"/>'))).status).toBe(200);
    expect((await attachRequest(app, 'HX-001', fileOf('<Document fourth="1"/>'))).status).toBe(200);
    parameters = [cell('ring_af', 900, 'mm'), cell('drop', 600, 'mm'), cell('new', 2, 'deg')];
    const later = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(later.parameterChanges).toEqual([
      { name: 'ring_af', before: { value: 800, unit: 'mm' }, after: { value: 900, unit: 'mm' } },
    ]);
  });

  test('the attached file saved again before its first import still compares with the file it replaced', async () => {
    let parameters = [cell('ring_af', 700, 'mm')];
    const bridge = standIn(() => parameters);
    const { app, designFolder, modelPath } = await designWithModel({ importModel: bridge.importModel });
    await importRequest(app);
    expect(
      (await attachRequest(app, 'HX-001', zipOf([{ name: 'Document.xml', text: '<Document b="1"/>' }])))
        .status,
    ).toBe(200);
    // The attached file is saved again in FreeCAD before its first import: other bytes.
    writeFileSync(modelPath, zipOf([{ name: 'Document.xml', text: '<Document b="2"/>' }]));
    parameters = [cell('ring_af', 750, 'mm')];
    const body = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(body.parameterChanges).toEqual([
      { name: 'ring_af', before: { value: 700, unit: 'mm' }, after: { value: 750, unit: 'mm' } },
    ]);
    // A kept file left by an attach that did not go through is never read: the revision holds
    // another file, and its parameter rows are there.
    writeFileSync(
      path.join(designFolder, 'derived', 'parameters-before-attach.json'),
      JSON.stringify({ importedSha256: 'a', attachedSha256: 'not-this-file', parameters: [] }),
    );
    writeFileSync(modelPath, zipOf([{ name: 'Document.xml', text: '<Document b="3"/>' }]));
    parameters = [cell('ring_af', 760, 'mm')];
    const next = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(next.parameterChanges).toEqual([
      { name: 'ring_af', before: { value: 750, unit: 'mm' }, after: { value: 760, unit: 'mm' } },
    ]);
    expect(readdirSync(path.join(designFolder, 'derived')).sort()).toEqual(['geometry.json', 'parts.glb']);
  });

  test('the same model again changes nothing in the database', async () => {
    const bridge = standIn(() => [cell('ring_af', 700, 'mm')]);
    const { app, library } = await designWithModel({ importModel: bridge.importModel });
    await importRequest(app);
    const rowsBefore = library.db.select().from(parameter).all();
    const body = importModelResponseSchema.parse(await (await importRequest(app)).json());
    expect(body).toMatchObject({ isModelUnchanged: true, parameterChanges: [] });
    expect(library.db.select().from(parameter).all()).toEqual(rowsBefore);
  });

  test('records when the model was imported: the same bytes keep the time, new bytes move it, attaching clears it', async () => {
    const bridge = standIn(() => [cell('ring_af', 700, 'mm')]);
    const clock = manualClock('2026-12-24T16:42:00.000Z');
    const { app, library, modelPath } = await designWithModel({
      importModel: bridge.importModel,
      now: clock.now,
    });
    const importedAt = () => library.db.select({ at: revision.importedAt }).from(revision).get()?.at;
    expect(importedAt()).toBeNull();
    await importRequest(app);
    expect(importedAt()).toBe('2026-12-24T16:42:00.000Z');
    const reconciliation = reconciliationResponseSchema.parse(
      await (await app.request('/api/designs/HX-001/reconciliation')).json(),
    );
    expect(reconciliation.lastImport).toEqual({
      importedAt: '2026-12-24T16:42:00.000Z',
      freecadVersion: '26.3.0',
      modelFileName: 'model.FCStd',
      helperCount: 0,
      parameterCount: 1,
      staleObjectNames: [],
    });
    expect(reconciliation.nextPartCodes).toEqual([]);
    // The design's own read carries the same time, for the design bar and the list of designs.
    const detail = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(detail.draft?.importedAt).toBe('2026-12-24T16:42:00.000Z');

    clock.advanceDays(1);
    await importRequest(app);
    expect(importedAt()).toBe('2026-12-24T16:42:00.000Z');

    writeFileSync(modelPath, zipOf([{ name: 'Document.xml', text: '<Document changed="1"/>' }]));
    await importRequest(app);
    expect(importedAt()).toBe('2026-12-25T16:42:00.000Z');

    await attachRequest(app, 'HX-001', hexPendantBytes());
    expect(importedAt()).toBeNull();
    const attached = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(attached.draft?.importedAt).toBeNull();
  });

  test('concurrent calls share one run, and attachModel waits for it', async () => {
    const bridge = standIn(() => []);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: ImportModel = async (input) => {
      await gate;
      return bridge.importModel(input);
    };
    const { app } = await designWithModel({ importModel: slow });
    const first = importRequest(app);
    const second = importRequest(app);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const attach = await failureOf(await attachRequest(app, 'HX-001', hexPendantBytes()));
    expect(attach).toMatchObject({ status: 409, body: { reason: 'import-running' } });
    release();
    const answers = await Promise.all([first, second]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    expect(bridge.calls).toHaveLength(1);
    // Done: the next call runs again.
    await importRequest(app);
    expect(bridge.calls).toHaveLength(2);
  });

  test.each([
    ['a unit with no column', cell('area', 12, 'mm^2'), 'is in mm^2'],
    ['a text cell', cell('note', null, null), 'holds no number'],
  ])('%s refuses the import, names the parameter, and keeps nothing', async (_what, bad, words) => {
    const bridge = standIn(() => [cell('ring_af', 700, 'mm'), bad]);
    const { app, designFolder } = await designWithModel({ importModel: bridge.importModel });
    const { status, body } = await failureOf(await importRequest(app));
    expect(status).toBe(422);
    expect(body).toMatchObject({ reason: 'unsupported-parameter', parameterName: bad.alias });
    expect(body.message).toContain(words);
    expect(readdirSync(path.join(designFolder, 'derived'))).toEqual([]);
    const detail = await detailOf(app);
    expect(detail.model.state).toBe('not-imported');
    expect(detail.parameters).toEqual([]);
  });

  test('no model, an unknown design and a malformed request are typed failures that start nothing', async () => {
    const bridge = standIn(() => []);
    const app = await startApp(path.join(tempFolder(), 'library'), { importModel: bridge.importModel });
    running.push(app);
    await command(app.app, 'createDesign', { code: 'HX-001', name: 'Hex pendant' });
    expect(await failureOf(await importRequest(app.app))).toMatchObject({
      status: 409,
      body: { reason: 'no-model' },
    });
    expect(await failureOf(await command(app.app, 'importModel', { designCode: 'HX-002' }))).toMatchObject({
      status: 404,
      body: { reason: 'design-not-found' },
    });
    expect((await failureOf(await command(app.app, 'importModel', {}))).status).toBe(400);
    expect(bridge.calls).toEqual([]);
  });

  test('a released revision is refused before FreeCAD starts, and by the trigger when the check is bypassed', async () => {
    const bridge = standIn(() => [cell('ring_af', 700, 'mm')]);
    const { app, library } = await designWithModel({ importModel: bridge.importModel });
    await importRequest(app);
    const row = findDesign(library.db, 'HX-001');
    if (row === undefined) throw new Error('no design');
    library.db
      .update(revision)
      .set({ status: 'released', releasedAt: '2026-12-24T16:00:00.000Z', snapshotSha256: 'b'.repeat(64) })
      .where(eq(revision.designId, row.id))
      .run();
    expect(await failureOf(await importRequest(app))).toMatchObject({
      status: 409,
      body: { reason: 'revision-not-draft' },
    });
    expect(bridge.calls).toHaveLength(1);

    const released = library.db.select().from(revision).where(eq(revision.designId, row.id)).get();
    let refusal: unknown = null;
    try {
      recordImport(library.db, released?.id ?? '', 'c'.repeat(64), '26.3.0', [], new Date());
    } catch (error) {
      refusal = databaseRefusalOf(error);
    }
    expect(refusal).toEqual({ reason: 'revision_not_draft', table: 'parameter' });
  });
});

describe('every typed bridge failure reaches the client as itself', () => {
  const failures: Record<(typeof bridgeImportFailureReasons)[number], ImportFailure> = {
    'freecad-not-found': { reason: 'freecad-not-found', path: '/nowhere', message: 'm' },
    timeout: { reason: 'timeout', timeoutMs: 1, message: 'm' },
    'no-result-file': { reason: 'no-result-file', exitCode: 0, signal: null, message: 'm' },
    'invalid-result': { reason: 'invalid-result', issues: 'x', message: 'm' },
    'version-mismatch': { reason: 'version-mismatch', expected: '26.3', found: '27.0', message: 'm' },
    'script-error': { reason: 'script-error', errorType: 'KeyError', traceback: '', message: 'm' },
    'unexpected-exit': { reason: 'unexpected-exit', exitCode: 1, signal: null, message: 'm' },
    'model-not-found': { reason: 'model-not-found', modelPath: '/x', message: 'm' },
    'model-unreadable': { reason: 'model-unreadable', modelPath: '/x', message: 'm' },
    'duplicate-ids': {
      reason: 'duplicate-ids',
      duplicates: [{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] }],
      message: 'm',
    },
    'model-changed': { reason: 'model-changed', message: 'm' },
    'invalid-input': { reason: 'invalid-input', field: 'modelPath', message: 'm' },
  };
  const modelFault = new Set(['model-not-found', 'model-unreadable', 'duplicate-ids', 'model-changed']);

  test.each(bridgeImportFailureReasons)('%s', async (reason) => {
    const importModel: ImportModel = () => Promise.resolve({ ok: false, ...failures[reason], diagnostics });
    const { app, designFolder } = await designWithModel({ importModel });
    const { status, body } = await failureOf(await importRequest(app));
    expect(status).toBe(modelFault.has(reason) ? 422 : 502);
    expect(body).toMatchObject({ reason: 'import-failed', bridgeReason: reason, message: 'm' });
    expect((await detailOf(app)).model.state).toBe('not-imported');
    const stopFile = path.join(designFolder, 'derived', 'import-stop.json');
    expect(existsSync(stopFile)).toBe(reason === 'duplicate-ids');
    if (reason === 'duplicate-ids') {
      expect(body.duplicates).toEqual([{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] }]);
      expect(importStopSchema.parse(JSON.parse(readFileSync(stopFile, 'utf8')))).toMatchObject({
        modelSha256: sha256Of(hexPendantBytes()),
      });
    }
  });

  test('a missing freecadcmd, from the real bridge', async () => {
    const bridge = createBridge({ freecadcmdPath: path.join(tempFolder(), 'no-freecadcmd') });
    const { app } = await designWithModel({ importModel: (input) => bridge.importModel(input) });
    expect(await failureOf(await importRequest(app))).toMatchObject({
      status: 502,
      body: { reason: 'import-failed', bridgeReason: 'freecad-not-found' },
    });
  });
});
