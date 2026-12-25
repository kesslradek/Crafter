// The cut list (FR-05, D13, D18, D21, D25), on plain data shaped like the hex pendant.
import type { FinishedSize, MaterialRef } from '@crafter/schema/api';
import { describe, expect, test } from 'vitest';
import { buildCutList, codesLabelOf, type CutListPart } from './cut-list.ts';
import type { ModelFacts, ModelParameter, PartRecord } from './part-record.ts';

const oak: MaterialRef = { code: 'oak', name: 'Oak, European', isWood: true };
const ash: MaterialRef = { code: 'ash', name: 'Ash, European', isWood: true };
const aluminium: MaterialRef = { code: 'aluminium-anodised', name: 'Aluminium, anodised', isWood: false };
const cable: MaterialRef = { code: 'two-core-cable', name: '2-core cable, 24 V side', isWood: false };

const axes: FinishedSize['axes'] = [
  [0, 0, 1],
  [0, 1, 0],
  [1, 0, 0],
];
const facts = (
  sizesMm: [number, number, number],
  volumeMm3: number,
  shapeFingerprint: string,
): ModelFacts => ({
  finishedSize: { sizesMm, axes },
  volumeMm3,
  shapeFingerprint,
});
const own = (values: Partial<PartRecord>): PartRecord => ({
  kind: 'made',
  material: oak,
  grainDirection: null,
  roughSize: null,
  lengthParameterName: null,
  typedLengthMm: null,
  ...values,
});
const leader = (code: string, name: string, record: PartRecord, model: ModelFacts | null): CutListPart => ({
  code,
  name,
  sameAsCode: null,
  record,
  model,
});
const follower = (code: string, name: string, sameAsCode: string, model: ModelFacts | null): CutListPart => ({
  code,
  name,
  sameAsCode,
  record: null,
  model,
});
const params: ModelParameter[] = [{ name: 'led_len', value: 2068.07, unit: 'mm' }];

const seg = facts([45, 60, 473.427], 939_753, 'seg');
const segWithHole = facts([45, 60, 473.427], 939_360, 'hole');
const parts: CutListPart[] = [
  leader(
    'P-001',
    'Ring segment 1',
    own({ roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 } }),
    segWithHole,
  ),
  leader('P-002', 'Ring segment 2', own({}), seg),
  ...['P-003', 'P-004', 'P-005', 'P-006'].map((c, i) => follower(c, `Ring segment ${i + 3}`, 'P-002', seg)),
  leader('P-007', 'Canopy', own({}), facts([30, 200, 230.94], 870_270, 'canopy')),
  leader('P-008', 'LED profile 1', own({ material: aluminium }), facts([7, 16, 346.41], 13_928, 'profile')),
  follower('P-009', 'LED profile 2', 'P-008', facts([7, 16, 346.41], 13_928, 'profile')),
  leader('P-020', 'LED strip', own({ material: null }), facts([10, 597, 689.356], 30_943, 'strip')),
  leader(
    'P-021',
    'Driver (placeholder)',
    own({ kind: 'bought', material: null }),
    facts([20, 40, 150], 120_000, 'driver'),
  ),
  leader(
    'P-025',
    'Cable gripper 1',
    own({ kind: 'bought', material: null }),
    facts([10, 10, 14], 1_100, 'grip'),
  ),
  follower('P-026', 'Cable gripper 2', 'P-025', facts([10, 10, 14], 1_100, 'grip')),
  follower('P-027', 'Cable gripper 3', 'P-025', facts([10, 10, 14], 1_100, 'grip')),
  leader('P-028', 'Feed cable', own({ material: cable }), facts([4, 4, 647.086], 8_130, 'feed')),
];

describe('the hex pendant, partly recorded', () => {
  const list = buildCutList({ parts, parameters: params, targetMoistureContentPct: null });
  const rows = list.groups.flatMap((g) => g.rows);
  const row = (code: string) => rows.find((r) => r.leaderCode === code);

  test('rows plus parts not on the list equal the parts (D13)', () => {
    expect(list.counts).toEqual({
      partCount: 15,
      onListPartCount: 11,
      notOnListPartCount: 4,
      rowCount: 6,
      incompleteRowCount: 2,
    });
    expect(list.notOnList.map((n) => [n.codesLabel, n.quantity, n.kind])).toEqual([
      [{ kind: 'single', code: 'P-021' }, 1, 'bought'],
      [{ kind: 'range', firstCode: 'P-025', lastCode: 'P-027' }, 3, 'bought'],
    ]);
  });

  test('a row of a group is named by what its members’ names share, not by its leader’s (FR-05)', () => {
    expect(row('P-002')?.name).toBe('Ring segment');
    expect(row('P-008')?.name).toBe('LED profile');
    expect(row('P-001')?.name).toBe('Ring segment 1');
    expect(row('P-007')?.name).toBe('Canopy');
    expect(list.notOnList.map((n) => n.name)).toEqual(['Driver (placeholder)', 'Cable gripper']);
  });

  test('five identical segments are one row of 5; the sixth stands apart as same size, other shape', () => {
    expect(row('P-002')).toMatchObject({
      quantity: 5,
      codesLabel: { kind: 'range', firstCode: 'P-002', lastCode: 'P-006' },
      dimensions: { kind: 'measured', thicknessMm: 45, widthMm: 60, lengthMm: 473.427, lengthAlong: 'grain' },
      sameSizeOtherShapeAs: [],
      isComplete: true,
    });
    expect(row('P-001')).toMatchObject({
      quantity: 1,
      sameSizeOtherShapeAs: [
        { leaderCode: 'P-002', codesLabel: { kind: 'range', firstCode: 'P-002', lastCode: 'P-006' } },
      ],
      roughSize: { state: 'entered', conflicts: [] },
    });
  });

  test('groups: oak by thickness, thickest first; other materials by name; no material last', () => {
    expect(list.groups.map((g) => [g.heading, g.pieceCount])).toEqual([
      [{ kind: 'wood', material: oak, thicknessMm: 45 }, 6],
      [{ kind: 'wood', material: oak, thicknessMm: 30 }, 1],
      [{ kind: 'material', material: cable }, 1],
      [{ kind: 'material', material: aluminium }, 2],
      [{ kind: 'no-material' }, 1],
    ]);
    // Same width and length: by code.
    expect(list.groups[0]?.rows.map((r) => r.leaderCode)).toEqual(['P-001', 'P-002']);
  });

  test('incomplete rows say why; the canopy waits for its grain, the strip for material and length', () => {
    expect(row('P-007')).toMatchObject({ dimensions: { kind: 'unordered' }, missing: ['grain-not-chosen'] });
    expect(row('P-020')).toMatchObject({
      dimensions: { kind: 'no-length' },
      missing: ['no-material', 'no-length'],
    });
    expect(list.incompleteReasons).toEqual([
      { reason: 'no-material', rowCount: 1 },
      { reason: 'grain-not-chosen', rowCount: 1 },
      { reason: 'no-length', rowCount: 1 },
    ]);
  });

  test('the moisture content is said once; not set, with wood on the list, the list is not complete', () => {
    expect(list.listReasons).toEqual(['moisture-content-not-set']);
    expect(list.isComplete).toBe(false);
  });
});

describe('a complete list', () => {
  test('every row has what it needs and the moisture content is set', () => {
    const complete = parts.map((p) =>
      p.code === 'P-007'
        ? { ...p, record: own({ grainDirection: [1, 0, 0] }) }
        : p.code === 'P-020'
          ? { ...p, record: own({ material: aluminium, lengthParameterName: 'led_len' }) }
          : p,
    );
    const list = buildCutList({ parts: complete, parameters: params, targetMoistureContentPct: 9 });
    expect(list.isComplete).toBe(true);
    expect(list.targetMoistureContentPct).toBe(9);
    const strip = list.groups.flatMap((g) => g.rows).find((r) => r.leaderCode === 'P-020');
    expect(strip?.dimensions).toMatchObject({ kind: 'length-only', lengthMm: 2068.07, source: 'parameter' });
  });

  test('with no wood on the list the moisture content is not asked for', () => {
    const list = buildCutList({
      parts: [
        leader('P-008', 'LED profile 1', own({ material: aluminium }), facts([7, 16, 346.41], 13_928, 'p')),
      ],
      parameters: [],
      targetMoistureContentPct: null,
    });
    expect(list.listReasons).toEqual([]);
    expect(list.isComplete).toBe(true);
  });
});

describe('ordering inside a group, and the group checks', () => {
  test('by width narrowest first, then length longest first, then code', () => {
    const list = buildCutList({
      parts: [
        leader('P-001', 'a', own({ material: ash }), facts([20, 80, 300], 400_000, 'a')),
        leader('P-002', 'b', own({ material: ash }), facts([20, 60, 300], 300_000, 'b')),
        leader('P-003', 'c', own({ material: ash }), facts([20, 60, 500], 500_000, 'c')),
        leader('P-004', 'd', own({ material: ash }), facts([20, 60, 500], 500_000, 'd')),
      ],
      parameters: [],
      targetMoistureContentPct: 9,
    });
    expect(list.groups[0]?.rows.map((r) => r.leaderCode)).toEqual(['P-003', 'P-004', 'P-002', 'P-001']);
    // Same size, other shape only against a group of two or more: these are all single.
    expect(list.groups[0]?.rows.every((r) => r.sameSizeOtherShapeAs.length === 0)).toBe(true);
  });

  test('a member missing from the model, or no longer of the leader’s shape, makes the row incomplete', () => {
    const list = buildCutList({
      parts: [
        leader('P-002', 'Ring segment 2', own({}), seg),
        follower('P-003', 'Ring segment 3', 'P-002', null),
        follower('P-004', 'Ring segment 4', 'P-002', segWithHole),
      ],
      parameters: [],
      targetMoistureContentPct: 9,
    });
    expect(list.groups[0]?.rows[0]).toMatchObject({
      quantity: 3,
      codesLabel: { kind: 'range', firstCode: 'P-002', lastCode: 'P-004' },
      missing: ['no-geometry', 'group-shapes-differ'],
    });
  });

  test('a natural piece is not on the list either', () => {
    const list = buildCutList({
      parts: [
        leader('P-001', 'Log', own({ kind: 'natural', material: null }), facts([200, 200, 600], 1e7, 'log')),
      ],
      parameters: [],
      targetMoistureContentPct: null,
    });
    expect(list.notOnList).toMatchObject([{ kind: 'natural', quantity: 1 }]);
    expect(list.counts).toMatchObject({ partCount: 1, onListPartCount: 0, notOnListPartCount: 1 });
  });
});

describe('codes in a row', () => {
  test('a range only for three or more consecutive codes', () => {
    expect(codesLabelOf(['P-002'])).toEqual({ kind: 'single', code: 'P-002' });
    expect(codesLabelOf(['P-002', 'P-003', 'P-004'])).toEqual({
      kind: 'range',
      firstCode: 'P-002',
      lastCode: 'P-004',
    });
    expect(codesLabelOf(['P-002', 'P-003'])).toEqual({ kind: 'list', codes: ['P-002', 'P-003'] });
    expect(codesLabelOf(['P-002', 'P-003', 'P-005'])).toEqual({
      kind: 'list',
      codes: ['P-002', 'P-003', 'P-005'],
    });
    expect(codesLabelOf(['P-998', 'P-999', 'P-1000'])).toEqual({
      kind: 'range',
      firstCode: 'P-998',
      lastCode: 'P-1000',
    });
  });
});
