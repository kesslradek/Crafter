import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  codePrefixByObjectType,
  designCodePattern,
  planObjectCodePattern,
  planObjectTypes,
} from './closed-sets.ts';
import { codeCounter, parameter, part, partGeometry, planObject, revision } from './tables.ts';
import {
  insertDesign,
  insertPart,
  insertRevision,
  sha,
  tempLibrary,
  timestamp,
  woodLayerId,
  type TempLibrary,
} from './test-support.ts';
import { ulid } from './ulid.ts';

let temp: TempLibrary;
beforeEach(() => {
  temp = tempLibrary();
});
afterEach(() => {
  temp.dispose();
});

const raw = (statement: string, ...params: unknown[]) =>
  temp.library.sqlite.prepare(statement).run(...params);

describe('foreign keys', () => {
  test('a link to a missing row is refused', () => {
    expect(() =>
      temp.library.db
        .insert(revision)
        .values({ id: ulid(), designId: ulid(), number: 1, status: 'draft', createdAt: timestamp })
        .run(),
    ).toThrow(/FOREIGN KEY constraint failed/);
  });

  test('a row that something points at cannot be deleted', () => {
    const designId = insertDesign(temp.library);
    insertRevision(temp.library, designId);
    expect(() => raw('DELETE FROM design WHERE id = ?', designId)).toThrow(/FOREIGN KEY constraint failed/);
  });

  test('a parameter must carry the model hash its revision has now (roadmap G9)', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const row = { revisionId, name: 'ring_af', valueMm: 700, comment: 'Ring: outer size across flats' };
    expect(() =>
      temp.library.db
        .insert(parameter)
        .values({ id: ulid(), ...row, modelSha256: sha('f') })
        .run(),
    ).toThrow(/FOREIGN KEY constraint failed/);
    temp.library.db
      .insert(parameter)
      .values({ id: ulid(), ...row, modelSha256: sha('a') })
      .run();

    // A new import cannot change the hash under the old cache: it must rebuild it.
    const reimport = () =>
      temp.library.db
        .update(revision)
        .set({ modelSha256: sha('c') })
        .where(eq(revision.id, revisionId))
        .run();
    expect(reimport).toThrow(/FOREIGN KEY constraint failed/);
    temp.library.db.transaction((tx) => {
      tx.delete(parameter).where(eq(parameter.revisionId, revisionId)).run();
      tx.update(revision)
        .set({ modelSha256: sha('c') })
        .where(eq(revision.id, revisionId))
        .run();
      tx.insert(parameter)
        .values({ id: ulid(), ...row, modelSha256: sha('c') })
        .run();
    });
  });

  test('deleting a plan object deletes its part row', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const id = insertPart(temp.library, revisionId, 'P-001');
    raw('DELETE FROM plan_object WHERE id = ?', id);
    expect(temp.library.db.select().from(part).all()).toEqual([]);
  });
});

describe('closed sets', () => {
  const check = /CHECK constraint failed/;

  test('revision.status refuses a value outside the set', () => {
    const designId = insertDesign(temp.library);
    expect(() =>
      raw(
        "INSERT INTO revision (id, design_id, number, status, created_at) VALUES (?, ?, 1, 'approved', ?)",
        ulid(),
        designId,
        timestamp,
      ),
    ).toThrow(check);
  });

  test('part.kind refuses a value outside the set', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const id = ulid();
    temp.library.db
      .insert(planObject)
      .values({ id, revisionId, code: 'P-001', objectType: 'part', layerId: woodLayerId })
      .run();
    expect(() => raw("INSERT INTO part (id, kind) VALUES (?, 'carved')", id)).toThrow(check);
  });

  test('plan_object.object_type refuses a value outside the set', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    expect(() =>
      raw(
        "INSERT INTO plan_object (id, revision_id, code, object_type, layer_id) VALUES (?, ?, 'P-001', 'gadget', ?)",
        ulid(),
        revisionId,
        woodLayerId,
      ),
    ).toThrow(check);
  });

  test('code_counter.prefix refuses a value outside the set', () => {
    const designId = insertDesign(temp.library);
    expect(() =>
      raw(
        "INSERT INTO code_counter (id, design_id, prefix, last_number) VALUES (?, ?, 'X', 1)",
        ulid(),
        designId,
      ),
    ).toThrow(check);
  });

  test('a design has at most one draft revision', () => {
    const designId = insertDesign(temp.library);
    insertRevision(temp.library, designId, 1);
    expect(() => insertRevision(temp.library, designId, 2)).toThrow(/UNIQUE constraint failed/);
  });

  test('a released revision needs its release time, model hash and snapshot hash', () => {
    const designId = insertDesign(temp.library);
    expect(() =>
      temp.library.db
        .insert(revision)
        .values({ id: ulid(), designId, number: 1, status: 'released', createdAt: timestamp })
        .run(),
    ).toThrow(check);
  });

  test('a follower part leaves its own specification empty (guidelines 6.4)', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const leader = insertPart(temp.library, revisionId, 'P-001');
    const follower = ulid();
    temp.library.db
      .insert(planObject)
      .values({ id: follower, revisionId, code: 'P-002', objectType: 'part', layerId: woodLayerId })
      .run();
    expect(() =>
      temp.library.db.insert(part).values({ id: follower, kind: 'made', sameAsPartId: leader }).run(),
    ).toThrow(check);
    temp.library.db.insert(part).values({ id: follower, sameAsPartId: leader }).run();
  });

  test('ids, timestamps and hashes must have their format', () => {
    expect(() =>
      raw(
        "INSERT INTO design (id, code, name, folder_path, created_at) VALUES ('not-a-ulid', 'HX-001', 'X', 'designs/HX-001', ?)",
        timestamp,
      ),
    ).toThrow(check);
    expect(() =>
      raw(
        "INSERT INTO design (id, code, name, folder_path, created_at) VALUES (?, 'HX-001', 'X', 'designs/HX-001', '24 December 2026')",
        ulid(),
      ),
    ).toThrow(check);
    const designId = insertDesign(temp.library);
    expect(() =>
      raw(
        "INSERT INTO revision (id, design_id, number, status, model_sha256, created_at) VALUES (?, ?, 1, 'draft', 'ABC', ?)",
        ulid(),
        designId,
        timestamp,
      ),
    ).toThrow(check);
  });
});

describe('plan object codes', () => {
  const samples = [
    'P-001',
    'P-999',
    'P-1000',
    'P-12345',
    'PH-001',
    'N-042',
    'P-000',
    'P-01',
    'P-0001',
    'P-01000',
    'P001',
    'p-001',
    'P-1a1',
    'P-',
    'PH-1000',
    'Q-001',
    'P-001 ',
  ];

  test('the SQL CHECK and the TypeScript pattern accept exactly the same codes, per object type', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    for (const objectType of planObjectTypes) {
      const prefix = codePrefixByObjectType[objectType];
      for (const sample of samples) {
        const code = sample.replace(/^[A-Z]+(?=-)/, (found) => (found === 'P' ? prefix : found));
        const expected = planObjectCodePattern.test(code) && code.startsWith(`${prefix}-`);
        const id = ulid();
        let accepted = true;
        try {
          temp.library.db
            .insert(planObject)
            .values({ id, revisionId, code, objectType, layerId: woodLayerId })
            .run();
          raw('DELETE FROM plan_object WHERE id = ?', id);
        } catch {
          accepted = false;
        }
        expect({ objectType, code, accepted }).toEqual({ objectType, code, accepted: expected });
      }
    }
  });

  test('a code is unique within a revision', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    insertPart(temp.library, revisionId, 'P-001');
    expect(() => insertPart(temp.library, revisionId, 'P-001')).toThrow(/UNIQUE constraint failed/);
  });

  test('code_counter keeps one row per design and prefix', () => {
    const designId = insertDesign(temp.library);
    temp.library.db.insert(codeCounter).values({ id: ulid(), designId, prefix: 'P', lastNumber: 3 }).run();
    expect(() =>
      temp.library.db.insert(codeCounter).values({ id: ulid(), designId, prefix: 'P', lastNumber: 4 }).run(),
    ).toThrow(/UNIQUE constraint failed/);
  });
});

describe('design codes and folders', () => {
  const insert = (code: string, folderPath: string) => () =>
    raw(
      'INSERT INTO design (id, code, name, folder_path, created_at) VALUES (?, ?, ?, ?, ?)',
      ulid(),
      code,
      'Hex pendant',
      folderPath,
      timestamp,
    );

  test('the SQL CHECK and the TypeScript pattern accept exactly the same codes', () => {
    const samples = ['HX-001', 'PW-999', 'ABC-010', 'ABCD-123', 'H-001', 'ABCDE-001', 'HX-000', 'HX-01'];
    for (const code of [...samples, 'hx-001', 'HX-0001', 'HX001', 'HX-1a1', 'HX-001 ', 'ÁX-001']) {
      let accepted = true;
      try {
        insert(code, `designs/${code}`)();
      } catch {
        accepted = false;
      }
      expect(accepted, code).toBe(designCodePattern.test(code));
    }
  });

  test('the folder is designs/ and the code, with an optional slug', () => {
    insert('HX-001', 'designs/HX-001')();
    insert('HX-002', 'designs/HX-002-hex-pendant-2')();
    for (const [code, folder] of [
      ['HX-003', 'designs/HX-004'],
      ['HX-003', 'HX-003'],
      ['HX-003', 'designs/HX-003-Hex'],
      ['HX-003', 'designs/HX-003-hex/x'],
      ['HX-003', 'designs/HX-003-../x'],
      ['HX-003', 'designs/HX-003hex'],
    ] as const) {
      expect(insert(code, folder), folder).toThrow(/CHECK constraint failed/);
    }
  });
});

describe('part_geometry', () => {
  const row = (id: string) => ({
    id,
    objectName: 'Segment1',
    label: 'Ring segment 1',
    shapeFingerprint: 'v1:0cf386cf7a32c91a',
    placementFingerprint: 'v1:0123456789abcdef',
    volumeMm3: 1000,
    areaMm2: 600,
    centreXMm: 1,
    centreYMm: 2,
    centreZMm: 3,
    finishedSizeMinMm: 45,
    finishedSizeMidMm: 60,
    finishedSizeMaxMm: 473.427,
    finishedSizeAxes: [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ] as [[number, number, number], [number, number, number], [number, number, number]],
    recordedAt: timestamp,
  });

  test('a part without a solid has no measures, and the groups are all or nothing', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const id = insertPart(temp.library, revisionId, 'P-001');
    const insert = (values: Partial<typeof partGeometry.$inferInsert>) => () =>
      temp.library.db
        .insert(partGeometry)
        .values({ ...row(id), ...values })
        .run();
    expect(insert({ finishedSizeAxes: null })).toThrow(/CHECK constraint failed/);
    expect(insert({ centreZMm: null })).toThrow(/CHECK constraint failed/);
    expect(insert({ areaMm2: null })).toThrow(/CHECK constraint failed/);
    expect(insert({ finishedSizeMinMm: 70 })).toThrow(/CHECK constraint failed/);
    insert({
      shapeFingerprint: null,
      placementFingerprint: null,
      volumeMm3: null,
      areaMm2: null,
      centreXMm: null,
      centreYMm: null,
      centreZMm: null,
      finishedSizeMinMm: null,
      finishedSizeMidMm: null,
      finishedSizeMaxMm: null,
      finishedSizeAxes: null,
    })();
  });

  test('it belongs to a part and goes with it', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    expect(() => temp.library.db.insert(partGeometry).values(row(ulid())).run()).toThrow(
      /FOREIGN KEY constraint failed/,
    );
    const id = insertPart(temp.library, revisionId, 'P-001');
    temp.library.db.insert(partGeometry).values(row(id)).run();
    raw('DELETE FROM plan_object WHERE id = ?', id);
    expect(temp.library.db.select().from(partGeometry).all()).toEqual([]);
  });
});
