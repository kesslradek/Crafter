import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { codePrefixByObjectType, planObjectCodePattern, planObjectTypes } from './closed-sets.ts';
import { codeCounter, parameter, part, planObject, revision } from './tables.ts';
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
      raw("INSERT INTO design (id, code, name, created_at) VALUES ('not-a-ulid', 'X', 'X', ?)", timestamp),
    ).toThrow(check);
    expect(() =>
      raw("INSERT INTO design (id, code, name, created_at) VALUES (?, 'X', 'X', '24 December 2026')", ulid()),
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
