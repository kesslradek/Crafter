import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { databaseRefusalOf } from './database.ts';
import { fixedLayers } from './seed/layers.ts';
import { parameter, part, partGeometry, planObject, revision } from './tables.ts';
import {
  insertDesign,
  insertPart,
  insertRevision,
  setStatus,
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

const geometryOf = (id: string) => ({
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

/** A revision holding one part with its stored geometry, and one parameter. */
const populatedRevision = () => {
  const designId = insertDesign(temp.library);
  const revisionId = insertRevision(temp.library, designId);
  const partId = insertPart(temp.library, revisionId, 'P-001');
  const parameterId = ulid();
  temp.library.db
    .insert(parameter)
    .values({ id: parameterId, revisionId, modelSha256: sha('a'), name: 'ring_af', valueMm: 700 })
    .run();
  temp.library.db.insert(partGeometry).values(geometryOf(partId)).run();
  return { designId, revisionId, partId, parameterId };
};

const refusal = (write: () => unknown) => {
  try {
    write();
  } catch (error) {
    return databaseRefusalOf(error);
  }
  return 'allowed';
};

const writes = (revisionId: string, partId: string, parameterId: string) => {
  const { db } = temp.library;
  return {
    plan_object: {
      insert: () =>
        db
          .insert(planObject)
          .values({ id: ulid(), revisionId, code: 'P-002', objectType: 'part', layerId: woodLayerId })
          .run(),
      update: () =>
        db.update(planObject).set({ layerId: fixedLayers[2].id }).where(eq(planObject.id, partId)).run(),
      delete: () => db.delete(planObject).where(eq(planObject.id, partId)).run(),
    },
    part: {
      insert: () => db.insert(part).values({ id: partId, kind: 'made' }).run(),
      update: () => db.update(part).set({ kind: 'bought' }).where(eq(part.id, partId)).run(),
      delete: () => db.delete(part).where(eq(part.id, partId)).run(),
    },
    part_geometry: {
      insert: () => db.insert(partGeometry).values(geometryOf(partId)).run(),
      update: () =>
        db.update(partGeometry).set({ label: 'Renamed' }).where(eq(partGeometry.id, partId)).run(),
      delete: () => db.delete(partGeometry).where(eq(partGeometry.id, partId)).run(),
    },
    parameter: {
      insert: () =>
        db
          .insert(parameter)
          .values({ id: ulid(), revisionId, modelSha256: sha('a'), name: 'drop', valueMm: 600 })
          .run(),
      update: () => db.update(parameter).set({ valueMm: 800 }).where(eq(parameter.id, parameterId)).run(),
      delete: () => db.delete(parameter).where(eq(parameter.id, parameterId)).run(),
    },
  };
};

describe.each(['released', 'superseded'] as const)(
  'a %s revision is read-only (guidelines 8, rule 4)',
  (status) => {
    for (const table of ['plan_object', 'part', 'part_geometry', 'parameter'] as const) {
      for (const operation of ['insert', 'update', 'delete'] as const) {
        test(`${operation} on ${table} is refused`, () => {
          const { revisionId, partId, parameterId } = populatedRevision();
          if (table === 'part' && operation === 'insert') {
            // A part row needs a plan_object row that is not yet a part: delete the part first.
            temp.library.db.delete(part).where(eq(part.id, partId)).run();
          }
          if (table === 'part_geometry' && operation === 'insert') {
            temp.library.db.delete(partGeometry).where(eq(partGeometry.id, partId)).run();
          }
          setStatus(temp.library, revisionId, 'released');
          if (status === 'superseded') setStatus(temp.library, revisionId, 'superseded');
          expect(refusal(writes(revisionId, partId, parameterId)[table][operation])).toEqual({
            reason: 'revision_not_draft',
            table,
          });
        });
      }
    }
  },
);

describe('a draft revision accepts every write', () => {
  for (const table of ['plan_object', 'part', 'part_geometry', 'parameter'] as const) {
    for (const operation of ['insert', 'update', 'delete'] as const) {
      test(`${operation} on ${table} is allowed`, () => {
        const { revisionId, partId, parameterId } = populatedRevision();
        if (table === 'part' && operation === 'insert')
          temp.library.db.delete(part).where(eq(part.id, partId)).run();
        if (table === 'part_geometry' && operation === 'insert')
          temp.library.db.delete(partGeometry).where(eq(partGeometry.id, partId)).run();
        expect(refusal(writes(revisionId, partId, parameterId)[table][operation])).toBe('allowed');
      });
    }
  }
});

describe('moving a row between revisions', () => {
  test('a draft object cannot be moved into a released revision, nor out of one', () => {
    const { designId, revisionId: released, partId } = populatedRevision();
    setStatus(temp.library, released, 'released');
    const draft = insertRevision(temp.library, designId, 2);
    const draftPart = insertPart(temp.library, draft, 'P-001');
    const move = (id: string, to: string) => () =>
      temp.library.db.update(planObject).set({ revisionId: to }).where(eq(planObject.id, id)).run();
    expect(refusal(move(draftPart, released))).toEqual({
      reason: 'revision_not_draft',
      table: 'plan_object',
    });
    expect(refusal(move(partId, draft))).toEqual({ reason: 'revision_not_draft', table: 'plan_object' });
  });
});

describe('the revision row', () => {
  test('a released revision can only become superseded', () => {
    const { revisionId } = populatedRevision();
    setStatus(temp.library, revisionId, 'released');
    const update = (values: Partial<typeof revision.$inferInsert>) => () =>
      temp.library.db.update(revision).set(values).where(eq(revision.id, revisionId)).run();
    const frozen = { reason: 'revision_frozen', table: 'revision' };
    expect(refusal(update({ status: 'draft', releasedAt: null }))).toEqual(frozen);
    expect(refusal(update({ modelSha256: sha('d') }))).toEqual(frozen);
    expect(refusal(update({ snapshotSha256: sha('e') }))).toEqual(frozen);
    expect(refusal(() => temp.library.db.delete(revision).where(eq(revision.id, revisionId)).run())).toEqual(
      frozen,
    );
    expect(refusal(update({ status: 'superseded' }))).toBe('allowed');
    expect(refusal(update({ status: 'released' }))).toEqual(frozen);
  });

  test('a draft revision can be released', () => {
    const designId = insertDesign(temp.library);
    const revisionId = insertRevision(temp.library, designId);
    expect(
      refusal(() =>
        temp.library.db
          .update(revision)
          .set({ status: 'released', releasedAt: timestamp, snapshotSha256: sha('b') })
          .where(eq(revision.id, revisionId))
          .run(),
      ),
    ).toBe('allowed');
  });
});

describe('the part subtype', () => {
  test('a part row must sit on a plan object of type part', () => {
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const id = ulid();
    temp.library.db
      .insert(planObject)
      .values({ id, revisionId, code: 'N-001', objectType: 'note', layerId: woodLayerId })
      .run();
    expect(refusal(() => temp.library.db.insert(part).values({ id, kind: 'made' }).run())).toEqual({
      reason: 'object_type_mismatch',
      table: 'part',
    });
  });

  test('the object type and the part id cannot change', () => {
    const { partId, revisionId } = populatedRevision();
    expect(
      refusal(() =>
        temp.library.db
          .update(planObject)
          .set({ objectType: 'note', code: 'N-001' })
          .where(eq(planObject.id, partId))
          .run(),
      ),
    ).toEqual({ reason: 'immutable', table: 'plan_object' });
    const other = ulid();
    temp.library.db
      .insert(planObject)
      .values({ id: other, revisionId, code: 'P-002', objectType: 'part', layerId: woodLayerId })
      .run();
    expect(
      refusal(() => temp.library.db.update(part).set({ id: other }).where(eq(part.id, partId)).run()),
    ).toEqual({
      reason: 'immutable',
      table: 'part',
    });
  });
});
