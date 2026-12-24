// Roadmap V1.1 through `app.request()`: designs, the draft revision and the model file, against a
// temporary library that is closed and opened again as a restarted server would.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { databaseRefusalOf, eq, revision, ulid } from '@crafter/schema';
import {
  apiFailureSchema,
  attachModelResponseSchema,
  designDetailSchema,
  designListSchema,
} from '@crafter/schema/api';
import { afterEach, describe, expect, test } from 'vitest';
import { designFolderPath, isFreecadModel, sha256Of, slugOf } from './design-files.ts';
import { createDraftRevision, findDesign, recordAttachedModel } from './designs.ts';
import {
  attachRequest,
  command,
  hexPendantBytes,
  manualClock,
  removeTempFolders,
  startApp,
  tempFolder,
  type RunningApp,
} from './test-support.ts';
import { zipOf } from './zip-for-tests.ts';

const running: RunningApp[] = [];
afterEach(() => {
  for (const app of running.splice(0)) app.close();
  removeTempFolders();
});

async function started(folder = path.join(tempFolder(), 'library'), options = {}) {
  const app = await startApp(folder, options);
  running.push(app);
  return { ...app, folder };
}

const hexPendant = { code: 'HX-001', name: 'Hex pendant', intendedUse: 'Pendant over a dining table' };

async function failureOf(response: Response) {
  return { status: response.status, body: apiFailureSchema.parse(await response.json()) };
}

/** Moves the draft on to released, as the release command will. Not a product route. */
function release(library: RunningApp['library'], designCode: string) {
  const row = findDesign(library.db, designCode);
  if (row === undefined) throw new Error('no design');
  library.db
    .update(revision)
    .set({
      status: 'released',
      modelSha256: 'a'.repeat(64),
      releasedAt: '2026-12-24T16:00:00.000Z',
      snapshotSha256: 'b'.repeat(64),
    })
    .where(eq(revision.designId, row.id))
    .run();
  return row;
}

describe('createDesign', () => {
  test('creates the design, its first draft revision and its folder', async () => {
    const clock = manualClock();
    const { app, folder } = await started(undefined, { now: clock.now });
    const response = await command(app, 'createDesign', hexPendant);
    expect(response.status).toBe(200);
    const body = designDetailSchema.parse(await response.json());
    expect(body.design).toMatchObject({
      code: 'HX-001',
      name: 'Hex pendant',
      intendedUse: 'Pendant over a dining table',
      folderPath: 'designs/HX-001-hex-pendant',
      createdAt: '2026-12-24T15:00:00.000Z',
      draftNumber: 1,
      hasModel: false,
    });
    expect(body.draft).toMatchObject({ number: 1, status: 'draft', modelSha256: null, freecadVersion: null });
    expect(body.model).toEqual({ state: 'none', fileSha256: null });
    expect(existsSync(path.join(folder, 'designs', 'HX-001-hex-pendant'))).toBe(true);

    const list = designListSchema.parse(await (await app.request('/api/designs')).json());
    expect(list.designs.map((design) => design.code)).toEqual(['HX-001']);
  });

  test('an empty intended use is stored as none', async () => {
    const { app } = await started();
    const body = designDetailSchema.parse(
      await (
        await command(app, 'createDesign', { code: 'PW-001', name: 'Pinwheel', intendedUse: '  ' })
      ).json(),
    );
    expect(body.design.intendedUse).toBeNull();
  });

  test.each(['hx-001', 'HX-1', 'HX-000', 'H-001', 'HEXAG-001', 'HX_001', ''])(
    'a malformed code %j is a typed 400 naming the field',
    async (code) => {
      const { app, folder } = await started();
      const { status, body } = await failureOf(await command(app, 'createDesign', { ...hexPendant, code }));
      expect(status).toBe(400);
      expect(body.reason).toBe('invalid-request');
      expect(body.issues?.some((issue) => issue.startsWith('code:'))).toBe(true);
      expect(readdirSync(path.join(folder, 'designs'))).toEqual([]);
    },
  );

  test('a missing name, a malformed body and no body are typed 400s', async () => {
    const { app } = await started();
    expect((await failureOf(await command(app, 'createDesign', { code: 'HX-001', name: ' ' }))).status).toBe(
      400,
    );
    const malformed = await app.request('/api/commands/createDesign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"code": ',
    });
    expect(await failureOf(malformed)).toMatchObject({ status: 400, body: { reason: 'invalid-request' } });
    const empty = await app.request('/api/commands/createDesign', { method: 'POST' });
    expect(await failureOf(empty)).toMatchObject({ status: 400, body: { reason: 'invalid-request' } });
  });

  test('a duplicate code is a typed 409 and changes nothing', async () => {
    const { app, folder } = await started();
    await command(app, 'createDesign', hexPendant);
    const { status, body } = await failureOf(
      await command(app, 'createDesign', { code: 'HX-001', name: 'Another lamp' }),
    );
    expect(status).toBe(409);
    expect(body.reason).toBe('design-code-taken');
    expect(readdirSync(path.join(folder, 'designs'))).toEqual(['HX-001-hex-pendant']);
  });

  test('a folder left in the library by hand is not taken over', async () => {
    const { app, folder } = await started();
    const { mkdirSync } = await import('node:fs');
    mkdirSync(path.join(folder, 'designs', 'HX-001-hex-pendant'));
    const { status, body } = await failureOf(await command(app, 'createDesign', hexPendant));
    expect(status).toBe(409);
    expect(body.reason).toBe('design-folder-exists');
    expect(designListSchema.parse(await (await app.request('/api/designs')).json()).designs).toEqual([]);
  });

  test('the folder name is the code and a slug of the name', () => {
    expect(slugOf('Lustr dubový — větší')).toBe('lustr-dubovy-vetsi');
    expect(designFolderPath('HX-001', '***')).toBe('designs/HX-001');
    expect(designFolderPath('HX-001', 'A very long name for a lamp that goes on and on forever')).toBe(
      'designs/HX-001-a-very-long-name-for-a-lamp-that-goes-on',
    );
  });
});

describe('the draft revision', () => {
  test('a second draft for the same design cannot exist: the command layer and the database both refuse', async () => {
    const { app, library } = await started();
    await command(app, 'createDesign', hexPendant);
    const row = findDesign(library.db, 'HX-001');
    if (row === undefined) throw new Error('no design');
    expect(createDraftRevision(library.db, row.id, new Date())).toMatchObject({
      ok: false,
      reason: 'draft-exists',
    });
    expect(() =>
      library.db
        .insert(revision)
        .values({
          id: ulid(),
          designId: row.id,
          number: 2,
          status: 'draft',
          createdAt: '2026-12-24T15:00:00.000Z',
        })
        .run(),
    ).toThrow(/UNIQUE constraint failed: revision.design_id/);
  });
});

describe('attachModel', () => {
  test('puts the file into model/model.FCStd and records its SHA-256 on the draft', async () => {
    const { app, folder } = await started();
    await command(app, 'createDesign', hexPendant);
    const bytes = hexPendantBytes();
    const response = await attachRequest(app, 'HX-001', bytes);
    expect(response.status).toBe(200);
    const body = attachModelResponseSchema.parse(await response.json());
    expect(body).toEqual({
      ok: true,
      designCode: 'HX-001',
      modelSha256: sha256Of(bytes),
      byteCount: bytes.byteLength,
      replacedModelPath: null,
    });
    const modelPath = path.join(folder, 'designs', 'HX-001-hex-pendant', 'model', 'model.FCStd');
    expect(sha256Of(readFileSync(modelPath))).toBe(sha256Of(bytes));
    // Nothing but the model is left in its folder: the upload was renamed into place.
    expect(readdirSync(path.dirname(modelPath))).toEqual(['model.FCStd']);

    const detail = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(detail.draft?.modelSha256).toBe(sha256Of(bytes));
    expect(detail.model).toEqual({ state: 'not-imported', fileSha256: sha256Of(bytes) });
    expect(detail.design.hasModel).toBe(true);
  });

  test('replacing the model keeps the old one in model/backup/; the same file again changes nothing', async () => {
    const clock = manualClock();
    const { app, folder } = await started(undefined, { now: clock.now });
    await command(app, 'createDesign', hexPendant);
    const first = hexPendantBytes();
    await attachRequest(app, 'HX-001', first);
    const again = attachModelResponseSchema.parse(await (await attachRequest(app, 'HX-001', first)).json());
    expect(again.replacedModelPath).toBeNull();

    const second = zipOf([{ name: 'Document.xml', text: '<Document/>' }]);
    clock.advanceDays(1);
    const body = attachModelResponseSchema.parse(await (await attachRequest(app, 'HX-001', second)).json());
    // The stamp's naming (V1.7): one convention, one rotation.
    expect(body.replacedModelPath).toBe(
      'designs/HX-001-hex-pendant/model/backup/model.20261225-150000-000.FCStd',
    );
    expect(sha256Of(readFileSync(path.join(folder, ...(body.replacedModelPath ?? '').split('/'))))).toBe(
      sha256Of(first),
    );
    const detail = designDetailSchema.parse(await (await app.request('/api/designs/HX-001')).json());
    expect(detail.draft?.modelSha256).toBe(sha256Of(second));
  });

  test('attach backups are rotated as the stamp rotates them: the last five; other files untouched', async () => {
    const clock = manualClock();
    const { app, folder } = await started(undefined, { now: clock.now });
    await command(app, 'createDesign', hexPendant);
    const backupDir = path.join(folder, 'designs', 'HX-001-hex-pendant', 'model', 'backup');
    const replaced: string[] = [];
    for (let n = 0; n < 8; n += 1) {
      if (n === 1) {
        // Files the rotation must never touch, including one in the old attach naming.
        mkdirSync(backupDir, { recursive: true });
        writeFileSync(path.join(backupDir, 'notes.txt'), 'mine');
        writeFileSync(path.join(backupDir, 'model-2026-12-24T15-00-00.000Z.FCStd'), 'old naming');
      }
      clock.advanceDays(1);
      const body = attachModelResponseSchema.parse(
        await (
          await attachRequest(app, 'HX-001', zipOf([{ name: 'Document.xml', text: `<D n="${String(n)}"/>` }]))
        ).json(),
      );
      if (body.replacedModelPath !== null) replaced.push(path.basename(body.replacedModelPath));
    }
    expect(replaced).toHaveLength(7);
    expect(readdirSync(backupDir).sort()).toEqual(
      [...replaced.slice(2), 'notes.txt', 'model-2026-12-24T15-00-00.000Z.FCStd'].sort(),
    );
  });

  test.each([
    [
      'a PNG',
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(40).fill(0)]),
    ],
    ['a zip without Document.xml', zipOf([{ name: 'other.xml', text: '<x/>' }])],
    ['a zip with Document.xml only in a folder', zipOf([{ name: 'inner/Document.xml', text: '<x/>' }])],
    ['an empty file', new Uint8Array()],
    ['a truncated FCStd', hexPendantBytes().subarray(0, 4000)],
  ])('%s is a typed 422 and nothing is written', async (_what, bytes) => {
    const { app, folder } = await started();
    await command(app, 'createDesign', hexPendant);
    const { status, body } = await failureOf(await attachRequest(app, 'HX-001', bytes));
    expect(status).toBe(422);
    expect(body.reason).toBe('not-a-freecad-model');
    expect(readdirSync(path.join(folder, 'designs', 'HX-001-hex-pendant'))).toEqual([]);
  });

  test('the check finds Document.xml in a real FCStd', () => {
    expect(isFreecadModel(hexPendantBytes())).toBe(true);
  });

  test('an unknown design is a typed 404; a missing file or code is a typed 400', async () => {
    const { app } = await started();
    expect(await failureOf(await attachRequest(app, 'HX-009', hexPendantBytes()))).toMatchObject({
      status: 404,
      body: { reason: 'design-not-found' },
    });
    const form = new FormData();
    form.set('designCode', 'HX-001');
    const noFile = await app.request('/api/commands/attachModel', { method: 'POST', body: form });
    expect(await failureOf(noFile)).toMatchObject({ status: 400, body: { reason: 'invalid-request' } });
    expect((await failureOf(await attachRequest(app, 'bad', hexPendantBytes()))).status).toBe(400);
  });

  test('an upload over the limit is a typed 413', async () => {
    const { app } = await started(undefined, { maxUploadBytes: 1000 });
    await command(app, 'createDesign', hexPendant);
    expect(await failureOf(await attachRequest(app, 'HX-001', hexPendantBytes()))).toMatchObject({
      status: 413,
      body: { reason: 'payload-too-large' },
    });
  });

  test('a released revision is refused by the command layer, and by the trigger when that is bypassed', async () => {
    const { app, library, folder } = await started();
    await command(app, 'createDesign', hexPendant);
    const row = release(library, 'HX-001');
    const { status, body } = await failureOf(await attachRequest(app, 'HX-001', hexPendantBytes()));
    expect(status).toBe(409);
    expect(body.reason).toBe('revision-not-draft');
    expect(body.message).toContain('revision 1 is released');
    expect(readdirSync(path.join(folder, 'designs', 'HX-001-hex-pendant'))).toEqual(['model']);
    expect(readdirSync(path.join(folder, 'designs', 'HX-001-hex-pendant', 'model'))).toEqual([]);

    const released = library.db.select().from(revision).where(eq(revision.designId, row.id)).get();
    if (released === undefined) throw new Error('no revision');
    let refusal: unknown = null;
    try {
      recordAttachedModel(library.db, released.id, 'c'.repeat(64));
    } catch (error) {
      refusal = databaseRefusalOf(error);
    }
    expect(refusal).toEqual({ reason: 'revision_frozen', table: 'revision' });
  });
});

describe('a restarted server', () => {
  test('finds the design and its model where it left them', async () => {
    const first = await started();
    await command(first.app, 'createDesign', hexPendant);
    await attachRequest(first.app, 'HX-001', hexPendantBytes());
    const before = await (await first.app.request('/api/designs/HX-001')).json();
    first.close();

    const second = await started(first.folder);
    const after = designDetailSchema.parse(await (await second.app.request('/api/designs/HX-001')).json());
    expect(after).toEqual(before);
    expect(after.model.state).toBe('not-imported');
    expect(after.draft?.modelSha256).toBe(sha256Of(hexPendantBytes()));
  });

  test('an unknown design code is a typed 404 and a malformed one a typed 400', async () => {
    const { app } = await started();
    expect((await failureOf(await app.request('/api/designs/HX-404'))).status).toBe(404);
    expect((await failureOf(await app.request('/api/designs/not-a-code'))).status).toBe(400);
  });
});
