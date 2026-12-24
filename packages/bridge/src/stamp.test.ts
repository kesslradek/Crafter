/**
 * Integration tests of the `stamp` job against the real `freecadcmd` (roadmap V1.4, FR-58, FR-61).
 *
 * Every test works on temporary copies laid out like a design folder (`…/model/<file>.FCStd`, so
 * backups go to `…/model/backup/`). The suite ends by checking that the committed fixtures are
 * unchanged, that no `__pycache__` was left, and that no job log went to the system temporary
 * folder. `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD tests, as in `freecad.test.ts`.
 */
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { createBridge, type Bridge, type Geometry, type StampInput, type StampOutcome } from './index.ts';
import { freecadFolder, resolveFreecadcmdPath } from './runner.ts';
import { stampModel, stampScript } from './stamp.ts';
import {
  committedFixtureSha256,
  findPycache,
  hexPendantPath,
  pinwheelLampPath,
  sha256OfFile,
  skipFreecad,
  tempDir,
} from './testing/fixtures.ts';

const freecadTimeoutMs = 90_000;
const freecadcmdPath = resolveFreecadcmdPath();
const logDir = await tempDir('crafter-bridge-logs-');
const bridge: Bridge = createBridge({ freecadcmdPath, logDir });

const temporary: string[] = [logDir];
afterAll(async () => {
  await Promise.all(temporary.map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A fixture copied to `<temp>/<folders…>/model/<name>`, as in a design folder. */
async function modelCopy(
  fixture: string,
  options: { folders?: string; name?: string } = {},
): Promise<string> {
  const root = await tempDir('crafter-stamp-test-');
  temporary.push(root);
  const dir = path.join(root, options.folders ?? 'design', 'model');
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, options.name ?? path.basename(fixture));
  await copyFile(fixture, target);
  return target;
}

async function importOk(modelPath: string): Promise<Geometry> {
  const out = await tempDir('crafter-stamp-out-');
  temporary.push(out);
  const outcome = await bridge.importModel({ modelPath, outputDir: path.join(out, 'derived') });
  if (!outcome.ok) throw new Error(`import failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.geometry;
}

async function stampOk(input: StampInput): Promise<Extract<StampOutcome, { ok: true }>> {
  const outcome = await bridge.stampModel(input);
  if (!outcome.ok) throw new Error(`stamp failed: ${outcome.reason}: ${outcome.message}`);
  return outcome;
}

/** Every entry of the model's folder, recursively, relative to it. */
async function folderContents(modelPath: string): Promise<string[]> {
  const dir = path.dirname(modelPath);
  const entries = await readdir(dir, { recursive: true });
  return entries.map(String).sort();
}

/** Assert a refused stamp left the model as it was and nothing beside it. */
async function assertUntouched(
  modelPath: string,
  sha: string,
  contentsBefore: readonly string[],
): Promise<void> {
  expect(await sha256OfFile(modelPath)).toBe(sha);
  expect(await folderContents(modelPath)).toEqual(contentsBefore);
}

const inspectSchema = z.object({
  comment: z.string(),
  entries: z.array(z.object({ name: z.string(), size: z.number(), sha256: z.string() })),
  properties: z.record(
    z.string(),
    z
      .object({
        type: z.string(),
        group: z.string(),
        doc: z.string(),
        status: z.array(z.string()),
        value: z.string(),
      })
      .nullable(),
  ),
  documentLabel: z.string(),
});

/** Zip entries, CrafterId declarations and document label of a model, read by FreeCAD's Python. */
async function inspect(modelPath: string, objectNames: readonly string[] = []) {
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_inspect.py',
    input: { modelPath, objectNames },
    valueSchema: inspectSchema,
  });
  if (!outcome.ok) throw new Error(`inspect failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.value;
}

/** The interface part of a model: GuiDocument.xml and every entry after it. */
function interfaceTail(entries: readonly { name: string; sha256: string }[]) {
  const index = entries.findIndex((e) => e.name === 'GuiDocument.xml');
  return index < 0 ? [] : entries.slice(index);
}

/** A variant of a temporary copy, made by a FreeCAD script and saved under a new name. */
async function variant(source: string, changes: readonly object[]): Promise<string> {
  const targetPath = path.join(path.dirname(source), `variant.FCStd`);
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_variant.py',
    input: { sourcePath: source, targetPath, changes },
    valueSchema: z.object({ targetPath: z.string() }),
  });
  if (!outcome.ok) throw new Error(`variant failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.value.targetPath;
}

const hexSha = committedFixtureSha256[hexPendantPath]!;
const pinSha = committedFixtureSha256[pinwheelLampPath]!;
const pinwheelOrder = ['Globe', 'Plank1', 'Plank2', 'Plank3', 'Plank4', 'StoneBase'];
const code = (n: number) => `P-${String(n).padStart(3, '0')}`;

describe.skipIf(skipFreecad)('stamp', { timeout: freecadTimeoutMs }, () => {
  test('pinwheel lamp: six solids stamped P-001 to P-006; import finds 6 parts, 0 unlinked; geometry unchanged', async () => {
    const modelPath = await modelCopy(pinwheelLampPath);
    await chmod(modelPath, 0o640);
    const before = await importOk(modelPath);
    expect(before.unlinkedSolids.map((u) => u.objectName)).toEqual(pinwheelOrder);
    const result = await stampOk({
      modelPath,
      expectedSha256: before.model.sha256,
      operations: pinwheelOrder.map((objectName, i) => ({ op: 'set', objectName, crafterId: code(i + 1) })),
    });
    expect(result.changed).toBe(true);
    expect(result.sha256Before).toBe(pinSha);
    expect(result.sha256).toBe(await sha256OfFile(modelPath));
    expect(result.sha256).not.toBe(pinSha);
    expect(result.applied.every((a) => a.changed)).toBe(true);
    expect(result.removedBackups).toEqual([]);
    // The old file is in model/backup/, byte for byte; nothing else is beside the model.
    expect(result.backupPath).not.toBeNull();
    const backupPath = result.backupPath ?? '';
    expect(path.dirname(backupPath)).toBe(path.join(path.dirname(modelPath), 'backup'));
    expect(path.basename(backupPath)).toMatch(/^pinwheel_lamp_test\.\d{8}-\d{6}-\d{3}\.FCStd$/);
    expect(await sha256OfFile(backupPath)).toBe(pinSha);
    expect(await folderContents(modelPath)).toEqual(
      ['backup', path.join('backup', path.basename(backupPath)), 'pinwheel_lamp_test.FCStd'].sort(),
    );

    const after = await importOk(modelPath);
    expect(after.model.sha256).toBe(result.sha256);
    expect(after.parts.map((p) => [p.crafterId, p.objectName])).toEqual(
      pinwheelOrder.map((name, i) => [code(i + 1), name]),
    );
    expect(after.unlinkedSolids).toEqual([]);
    expect(after.staleObjectNames).toEqual([]);
    expect(after.model.documentName).toBe(before.model.documentName);
    for (const part of after.parts) {
      expect(part.problems, part.crafterId).toEqual([]);
      const was = before.unlinkedSolids.find((u) => u.objectName === part.objectName);
      expect(part.measures, part.objectName).toEqual(was?.measures);
      expect(part.shapeFingerprint, part.objectName).toBe(was?.shapeFingerprint);
    }
    expect(after.parameters).toEqual(before.parameters);
    // The stamped file keeps the model's permission bits.
    expect((await stat(modelPath)).mode & 0o777).toBe(0o640);
  });

  test('a stamped property is declared exactly as the hex pendant fixture declares CrafterId', async () => {
    const modelPath = await modelCopy(pinwheelLampPath);
    await stampOk({
      modelPath,
      expectedSha256: pinSha,
      operations: [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }],
    });
    const stamped = await inspect(modelPath, ['Globe', 'Plank1']);
    const fixture = await inspect(await modelCopy(hexPendantPath), ['Segment1']);
    const reference = fixture.properties['Segment1'];
    expect(reference).not.toBeNull();
    expect(stamped.properties['Globe']).toEqual({ ...reference, value: 'P-001' });
    expect(stamped.properties['Plank1']).toBeNull();
    // saveCopy keeps the document's name: it is the model's file name, not a temporary one.
    expect(stamped.documentLabel).toBe('pinwheel_lamp_test');
  });

  test('interface data: carried over byte for byte by default; dropped by a headless save with "drop"', async () => {
    const original = await inspect(await modelCopy(pinwheelLampPath));
    const originalTail = interfaceTail(original.entries);
    expect(originalTail.map((e) => e.name)).toContain('thumbnails/Thumbnail.png');
    expect(originalTail).toHaveLength(20);

    const carried = await modelCopy(pinwheelLampPath);
    const kept = await stampOk({
      modelPath: carried,
      expectedSha256: pinSha,
      operations: [{ op: 'set', objectName: 'Plank2', crafterId: 'P-003' }],
    });
    expect(kept.interfaceData).toEqual({ mode: 'carry-over', entriesInModel: 20, entriesCarried: 20 });
    const withData = await inspect(carried);
    expect(withData.comment).toBe(original.comment);
    // Same entries in the same order; the interface's are byte-identical and still last.
    expect(withData.entries.map((e) => e.name)).toEqual(original.entries.map((e) => e.name));
    expect(interfaceTail(withData.entries)).toEqual(originalTail);
    // What a headless save rewrites: Document.xml and every shape file (OCCT 8 sets a "checked" flag).
    const differ = withData.entries
      .filter((e, i) => e.sha256 !== original.entries[i]?.sha256)
      .map((e) => e.name);
    expect(differ).toEqual([
      'Document.xml',
      ...pinwheelOrder.map((n) => `${n}.Shape.brp`).sort(sortLikeFile(original)),
    ]);

    const dropped = await modelCopy(pinwheelLampPath);
    const lost = await stampOk({
      modelPath: dropped,
      expectedSha256: pinSha,
      operations: [{ op: 'set', objectName: 'Plank2', crafterId: 'P-003' }],
      interfaceData: 'drop',
    });
    expect(lost.interfaceData).toEqual({ mode: 'drop', entriesInModel: 20, entriesCarried: 0 });
    const without = await inspect(dropped);
    expect(interfaceTail(without.entries)).toEqual([]);
    expect(without.entries.map((e) => e.name)).toEqual(
      original.entries.slice(0, original.entries.length - 20).map((e) => e.name),
    );
    // Both import the same.
    const a = await importOk(carried);
    const b = await importOk(dropped);
    expect(a.parts).toEqual(b.parts);
  });

  test('hex pendant: clear one part, import finds 27 and the object unlinked; set it back and the import is the same', async () => {
    const modelPath = await modelCopy(hexPendantPath);
    const original = await importOk(modelPath);
    const originalTail = interfaceTail((await inspect(modelPath)).entries);
    expect(originalTail).toHaveLength(251);
    const cleared = await stampOk({
      modelPath,
      expectedSha256: original.model.sha256,
      operations: [{ op: 'clear', objectName: 'Canopy' }],
    });
    expect(cleared.applied).toEqual([
      { op: 'clear', objectName: 'Canopy', crafterId: 'P-007', changed: true },
    ]);
    const without = await importOk(modelPath);
    expect(without.parts).toHaveLength(27);
    expect(without.parts.map((p) => p.crafterId)).not.toContain('P-007');
    expect(without.unlinkedSolids.map((u) => u.objectName)).toEqual(['Canopy']);

    const restored = await stampOk({
      modelPath,
      expectedSha256: without.model.sha256,
      operations: [{ op: 'set', objectName: 'Canopy', crafterId: 'P-007' }],
    });
    expect(restored.backupPath).not.toBe(cleared.backupPath);
    const back = await importOk(modelPath);
    expect(back.model.sha256).toBe(restored.sha256);
    expect({ ...back, model: { ...back.model, sha256: '' } }).toEqual({
      ...original,
      model: { ...original.model, sha256: '' },
    });
    // Two stamps later the interface data is still the original's, byte for byte.
    expect(interfaceTail((await inspect(modelPath)).entries)).toEqual(originalTail);
  });

  test('the duplicate-ID repair: clear the copy, and import succeeds', async () => {
    const source = await modelCopy(hexPendantPath);
    const duplicated = await variant(source, [
      { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
    ]);
    await rm(source);
    const refused = await bridge.importModel({
      modelPath: duplicated,
      outputDir: path.join(path.dirname(duplicated), 'derived-check'),
    });
    expect(refused).toMatchObject({ ok: false, reason: 'duplicate-ids' });
    const repaired = await stampOk({
      modelPath: duplicated,
      expectedSha256: await sha256OfFile(duplicated),
      operations: [{ op: 'clear', objectName: 'Segment2' }],
    });
    // A file saved headless has no interface data to carry.
    expect(repaired.interfaceData).toEqual({ mode: 'carry-over', entriesInModel: 0, entriesCarried: 0 });
    const geometry = await importOk(duplicated);
    expect(geometry.parts).toHaveLength(27);
    expect(geometry.parts.find((p) => p.crafterId === 'P-001')?.objectName).toBe('Segment1');
    expect(geometry.unlinkedSolids.map((u) => u.objectName)).toEqual(['Segment2']);
  });

  test('two duplicated IDs settled one at a time: the stamp leaves the other duplicate as it was', async () => {
    const source = await modelCopy(hexPendantPath);
    const duplicated = await variant(source, [
      { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
      { op: 'set-crafter-id', objectName: 'Profile2', crafterId: 'P-008' },
    ]);
    await rm(source);
    const outputDir = path.join(path.dirname(duplicated), 'derived-check');
    const first = await stampOk({
      modelPath: duplicated,
      expectedSha256: await sha256OfFile(duplicated),
      operations: [{ op: 'clear', objectName: 'Segment2' }],
    });
    expect(first.changed).toBe(true);
    const stillStopped = await bridge.importModel({ modelPath: duplicated, outputDir });
    expect(stillStopped).toMatchObject({
      ok: false,
      reason: 'duplicate-ids',
      duplicates: [{ crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] }],
    });
    // A stamp still never adds an object to a duplicate: setting P-008 on a third object is refused.
    const worse = await bridge.stampModel({
      modelPath: duplicated,
      expectedSha256: first.sha256,
      operations: [{ op: 'set', objectName: 'Segment2', crafterId: 'P-008' }],
    });
    expect(worse).toMatchObject({
      ok: false,
      reason: 'operations-refused',
      refusals: [
        { objectName: 'Segment2', reason: 'code-in-use', otherObjectNames: ['Profile1', 'Profile2'] },
      ],
    });
    await stampOk({
      modelPath: duplicated,
      expectedSha256: first.sha256,
      operations: [{ op: 'clear', objectName: 'Profile1' }],
    });
    const geometry = await importOk(duplicated);
    expect(geometry.parts).toHaveLength(26);
    expect(geometry.parts.find((p) => p.crafterId === 'P-008')?.objectName).toBe('Profile2');
    expect(geometry.unlinkedSolids.map((u) => u.objectName)).toEqual(['Profile1', 'Segment2']);
  });

  test('a PartDesign body can be stamped and is then one part', async () => {
    const root = await tempDir('crafter-stamp-pd-');
    temporary.push(root);
    await mkdir(path.join(root, 'model'));
    const built = await bridge.runner.run({
      script: 'testing/crafter_test_partdesign.py',
      input: { targetPath: path.join(root, 'model', 'body.FCStd') },
      valueSchema: z.object({ targetPath: z.string(), volumeMm3: z.number() }),
    });
    if (!built.ok) throw new Error(`build failed: ${built.reason}: ${built.message}`);
    const modelPath = built.value.targetPath;
    const before = await importOk(modelPath);
    expect(before.parts).toEqual([]);
    await stampOk({
      modelPath,
      expectedSha256: before.model.sha256,
      operations: [{ op: 'set', objectName: 'Body', crafterId: 'P-001' }],
    });
    const after = await importOk(modelPath);
    expect(after.parts.map((p) => [p.crafterId, p.objectName, p.typeId, p.problems])).toEqual([
      ['P-001', 'Body', 'PartDesign::Body', []],
    ]);
    expect(after.parts[0]?.measures?.volumeMm3).toBeCloseTo(8000, 6);
    expect(after.unlinkedSolids).toEqual([]);
  });

  describe('refusals leave the model byte-identical and nothing beside it', () => {
    const refusalCases: readonly {
      name: string;
      operations: StampInput['operations'];
      refusals: readonly object[];
    }[] = [
      {
        name: 'an object that does not exist',
        operations: [{ op: 'set', objectName: 'NoSuchObject', crafterId: 'P-100' }],
        refusals: [{ index: 0, reason: 'object-not-found', objectName: 'NoSuchObject' }],
      },
      {
        name: 'a set on an object that already has another ID',
        operations: [{ op: 'set', objectName: 'Segment1', crafterId: 'P-100' }],
        refusals: [{ reason: 'already-stamped', objectName: 'Segment1', existingCrafterId: 'P-001' }],
      },
      {
        name: 'a set of a code another object has',
        operations: [{ op: 'set', objectName: 'GrooveCutter', crafterId: 'P-001' }],
        refusals: [{ reason: 'code-in-use', objectName: 'GrooveCutter', otherObjectNames: ['Segment1'] }],
      },
      {
        name: 'a clear on an object without an ID',
        operations: [{ op: 'clear', objectName: 'GrooveCutter' }],
        refusals: [{ reason: 'no-id', objectName: 'GrooveCutter' }],
      },
      {
        name: 'two operations on one object',
        operations: [
          { op: 'clear', objectName: 'Segment1' },
          { op: 'set', objectName: 'Segment1', crafterId: 'P-100' },
        ],
        refusals: [{ index: 1, reason: 'repeated-object' }],
      },
      {
        name: 'one code for two objects',
        operations: [
          { op: 'set', objectName: 'GrooveCutter', crafterId: 'P-100' },
          { op: 'set', objectName: 'EntryHole', crafterId: 'P-100' },
        ],
        refusals: [{ index: 1, reason: 'repeated-code', objectName: 'EntryHole' }],
      },
      {
        name: 'a good operation with a bad one (all or nothing)',
        operations: [
          { op: 'clear', objectName: 'Canopy' },
          { op: 'set', objectName: 'NoSuchObject', crafterId: 'P-100' },
        ],
        refusals: [{ index: 1, reason: 'object-not-found' }],
      },
    ];
    for (const c of refusalCases) {
      test(c.name, async () => {
        const modelPath = await modelCopy(hexPendantPath);
        const contents = await folderContents(modelPath);
        const outcome = await bridge.stampModel({
          modelPath,
          expectedSha256: hexSha,
          operations: c.operations,
        });
        expect(outcome).toMatchObject({ ok: false, reason: 'operations-refused' });
        if (!outcome.ok && outcome.reason === 'operations-refused') {
          expect(outcome.refusals).toHaveLength(c.refusals.length);
          c.refusals.forEach((r, i) => {
            expect(outcome.refusals[i]).toMatchObject(r);
          });
        }
        await assertUntouched(modelPath, hexSha, contents);
      });
    }

    test('a malformed code is refused before FreeCAD runs, and by the job itself', async () => {
      const modelPath = await modelCopy(hexPendantPath);
      const contents = await folderContents(modelPath);
      for (const crafterId of ['P-1', 'p-100', 'P-000', 'P-0100', 'J-100', ' P-100', '']) {
        const outcome = await bridge.stampModel({
          modelPath,
          expectedSha256: hexSha,
          operations: [{ op: 'set', objectName: 'GrooveCutter', crafterId }],
        });
        expect(outcome, crafterId).toMatchObject({ ok: false, reason: 'invalid-input', diagnostics: null });
      }
      // The job's own check, reached by running the script directly on a working copy.
      const work = path.join(path.dirname(modelPath), 'work');
      await mkdir(work);
      const workingPath = path.join(work, 'copy.FCStd');
      await copyFile(modelPath, workingPath);
      const direct = await bridge.runner.run({
        script: stampScript,
        input: {
          workingPath,
          outputPath: path.join(work, 'out.FCStd'),
          expectedSha256: hexSha,
          operations: [{ op: 'set', objectName: 'GrooveCutter', crafterId: 'P-1' }],
          interfaceData: 'carry-over',
        },
        valueSchema: z.unknown(),
      });
      expect(direct).toMatchObject({ ok: false, reason: 'job-failed', code: 'operations-refused' });
      expect(direct.ok ? null : 'details' in direct ? direct.details : null).toMatchObject({
        refusals: [{ reason: 'invalid-code', crafterId: 'P-1' }],
      });
      expect(await readdir(work)).toEqual(['copy.FCStd']);
      await rm(work, { recursive: true });
      await assertUntouched(modelPath, hexSha, contents);
    });

    test('a set of the code the object already has is a no-op: nothing is written', async () => {
      const modelPath = await modelCopy(hexPendantPath);
      const contents = await folderContents(modelPath);
      const outcome = await stampOk({
        modelPath,
        expectedSha256: hexSha,
        operations: [{ op: 'set', objectName: 'Segment1', crafterId: 'P-001' }],
      });
      expect(outcome).toMatchObject({ changed: false, sha256: hexSha, backupPath: null });
      await assertUntouched(modelPath, hexSha, contents);
    });

    test('a wrong expected hash is refused before anything is copied', async () => {
      const modelPath = await modelCopy(hexPendantPath);
      const contents = await folderContents(modelPath);
      const outcome = await bridge.stampModel({
        modelPath,
        expectedSha256: pinSha,
        operations: [{ op: 'clear', objectName: 'Canopy' }],
      });
      expect(outcome).toMatchObject({
        ok: false,
        reason: 'model-changed',
        stage: 'before-copy',
        diagnostics: null,
      });
      await assertUntouched(modelPath, hexSha, contents);
    });

    test('a stamp that fails validation (an ID on an object with no solid) leaves the old file in place', async () => {
      const modelPath = await modelCopy(hexPendantPath);
      const contents = await folderContents(modelPath);
      const outcome = await bridge.stampModel({
        modelPath,
        expectedSha256: hexSha,
        operations: [{ op: 'set', objectName: 'Params', crafterId: 'P-100' }],
      });
      expect(outcome).toMatchObject({
        ok: false,
        reason: 'invalid-parts',
        parts: [{ objectName: 'Params', crafterId: 'P-100', problems: ['no-shape'] }],
      });
      await assertUntouched(modelPath, hexSha, contents);
    });

    test('a stamp that times out leaves the old file in place', async () => {
      const modelPath = await modelCopy(hexPendantPath);
      const contents = await folderContents(modelPath);
      const outcome = await bridge.stampModel({
        modelPath,
        expectedSha256: hexSha,
        operations: [{ op: 'clear', objectName: 'Canopy' }],
        timeoutMs: 200,
      });
      expect(outcome).toMatchObject({ ok: false, reason: 'timeout' });
      expect(outcome.diagnostics?.logPath?.startsWith(logDir)).toBe(true);
      await assertUntouched(modelPath, hexSha, contents);
    });
  });

  describe('S6 guards: the model changing between validation and the swap', () => {
    // A whole second, so a test can put the modification time back exactly.
    const fixedTime = new Date('2026-01-01T00:00:00Z');

    test('a new modification time (same bytes) is refused', async () => {
      const modelPath = await modelCopy(pinwheelLampPath);
      await utimes(modelPath, fixedTime, fixedTime);
      const contents = await folderContents(modelPath);
      const outcome = await stampModel(
        bridge.runner,
        {
          modelPath,
          expectedSha256: pinSha,
          operations: [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }],
        },
        // Pretend FreeCAD saved the same bytes again.
        {
          beforeSwap: async () => {
            await writeFile(modelPath, await readFile(modelPath));
          },
        },
      );
      expect(outcome).toMatchObject({
        ok: false,
        reason: 'model-changed',
        stage: 'before-swap',
        moved: 'mtime-or-size',
      });
      await assertUntouched(modelPath, pinSha, contents);
    });

    test('new bytes with the same size and modification time are refused by the hash', async () => {
      const modelPath = await modelCopy(pinwheelLampPath);
      await utimes(modelPath, fixedTime, fixedTime);
      const contents = await folderContents(modelPath);
      let written = '';
      const outcome = await stampModel(
        bridge.runner,
        {
          modelPath,
          expectedSha256: pinSha,
          operations: [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }],
        },
        {
          beforeSwap: async () => {
            const bytes = await readFile(modelPath);
            bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
            await writeFile(modelPath, bytes);
            await utimes(modelPath, fixedTime, fixedTime);
            written = await sha256OfFile(modelPath);
          },
        },
      );
      expect((await stat(modelPath)).mtimeMs).toBe(fixedTime.getTime());
      expect(outcome).toMatchObject({
        ok: false,
        reason: 'model-changed',
        stage: 'before-swap',
        moved: 'hash',
      });
      // The file is what the other writer left, not the stamp; no backup, no temporary file.
      await assertUntouched(modelPath, written, contents);
    });
  });

  test('only the last five backups are kept; other files in backup/ are not touched', async () => {
    const modelPath = await modelCopy(pinwheelLampPath);
    const backupDir = path.join(path.dirname(modelPath), 'backup');
    await mkdir(backupDir);
    const old = [1, 2, 3, 4, 5].map((n) => `pinwheel_lamp_test.20200101-000000-00${String(n)}.FCStd`);
    const others = ['notes.txt', 'other_model.20200101-000000-000.FCStd', 'pinwheel_lamp_test.FCStd'];
    for (const name of [...old, ...others]) await writeFile(path.join(backupDir, name), name);
    const first = await stampOk({
      modelPath,
      expectedSha256: pinSha,
      operations: [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }],
    });
    expect(first.removedBackups).toEqual([path.join(backupDir, old[0] ?? '')]);
    const second = await stampOk({
      modelPath,
      expectedSha256: first.sha256,
      operations: [{ op: 'set', objectName: 'Plank1', crafterId: 'P-002' }],
      backupsKept: 5,
    });
    expect(second.removedBackups).toEqual([path.join(backupDir, old[1] ?? '')]);
    const kept = (await readdir(backupDir)).sort();
    expect(kept).toEqual(
      [
        ...old.slice(2),
        ...others,
        path.basename(first.backupPath ?? ''),
        path.basename(second.backupPath ?? ''),
      ].sort(),
    );
    expect(await sha256OfFile(first.backupPath ?? '')).toBe(pinSha);
    expect(await sha256OfFile(second.backupPath ?? '')).toBe(first.sha256);
  });

  test('a model path with spaces and non-ASCII characters', async () => {
    const modelPath = await modelCopy(pinwheelLampPath, {
      folders: 'knihovna ž č/návrh 1',
      name: 'lampa větrník.FCStd',
    });
    const result = await stampOk({
      modelPath,
      expectedSha256: pinSha,
      operations: [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }],
    });
    expect(path.basename(result.backupPath ?? '')).toMatch(/^lampa větrník\.\d{8}-\d{6}-\d{3}\.FCStd$/);
    const geometry = await importOk(modelPath);
    expect(geometry.parts.map((p) => p.crafterId)).toEqual(['P-001']);
    expect(geometry.model.fileName).toBe('lampa větrník.FCStd');
  });

  test('two identical stamps on identical inputs: reported, not asserted', async () => {
    const operations: StampInput['operations'] = [{ op: 'set', objectName: 'Globe', crafterId: 'P-001' }];
    const a = await modelCopy(pinwheelLampPath);
    const b = await modelCopy(pinwheelLampPath);
    await stampOk({ modelPath: a, expectedSha256: pinSha, operations });
    // Zip entry times have a two-second resolution: wait past it so a timestamp would show.
    await new Promise((resolve) => setTimeout(resolve, 2_100));
    await stampOk({ modelPath: b, expectedSha256: pinSha, operations });
    const [ia, ib] = [await inspect(a), await inspect(b)];
    const differentEntries = ia.entries
      .filter((e, i) => e.sha256 !== ib.entries[i]?.sha256)
      .map((e) => e.name);
    const identical = (await sha256OfFile(a)) === (await sha256OfFile(b));
    console.info(
      `[stamp] two identical stamps: files byte-identical: ${String(identical)}; entries whose content differs: ${differentEntries.length === 0 ? 'none' : differentEntries.join(', ')}`,
    );
    expect(ia.entries.map((e) => e.name)).toEqual(ib.entries.map((e) => e.name));
  });
});

/** Sort entry names in the order they appear in a model's zip. */
function sortLikeFile(model: { entries: readonly { name: string }[] }) {
  const order = new Map(model.entries.map((e, i) => [e.name, i]));
  return (x: string, y: string) => (order.get(x) ?? 0) - (order.get(y) ?? 0);
}

// These run last and also run when FreeCAD tests are skipped.
describe('after the stamp suite', () => {
  test('no __pycache__ under packages/bridge/freecad', async () => {
    expect(await findPycache(freecadFolder)).toEqual([]);
  });

  test('the committed fixtures are byte-identical', async () => {
    for (const [file, sha] of Object.entries(committedFixtureSha256)) {
      expect(await sha256OfFile(file), file).toBe(sha);
    }
  });

  test('no job log of this suite went to the system temporary folder', async () => {
    const ours = new Set(await readdir(logDir));
    const leaked = (await readdir(tmpdir())).filter((name) => ours.has(name));
    expect(leaked).toEqual([]);
    expect(skipFreecad || ours.size > 0).toBe(true);
    await rm(logDir, { recursive: true, force: true });
    expect(existsSync(logDir)).toBe(false);
  });
});
