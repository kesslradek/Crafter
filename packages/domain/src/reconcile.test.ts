// The reconcile rules (guidelines 7.4, roadmap V1.3) on plain data. Each case has a test where it
// applies and one where it just does not.
import type { FinishedSize } from '@crafter/schema/api';
import { describe, expect, test } from 'vitest';
import {
  compareCodes,
  reconcile,
  type FoundPart,
  type FoundSolid,
  type ImportFindings,
  type PartGeometry,
  type PlanPart,
  type Vector3,
} from './reconcile.ts';

const size = (a: number, b: number, c: number): FinishedSize => ({
  sizesMm: [a, b, c],
  axes: [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
});

const geometry = (over: Partial<PartGeometry> = {}): PartGeometry => ({
  objectName: 'Segment1',
  label: 'Ring segment 1',
  shapeFingerprint: 'v1:shape-segment',
  placementFingerprint: 'v1:place-1',
  volumeMm3: 1000,
  centreMm: [0, 0, 0],
  finishedSize: size(45, 60, 473.427),
  ...over,
});

const planPart = (
  code: string,
  over: Partial<PartGeometry> = {},
  sameAsCode: string | null = null,
): PlanPart => ({
  code,
  sameAsCode,
  stored: geometry(over),
});

const found = (crafterId: string, over: Partial<PartGeometry> = {}): FoundPart => ({
  ...geometry(over),
  crafterId,
  problems: [],
  hints: { layer: 'wood', material: 'Oak, European', kind: 'part', note: null },
});

const solid = (objectName: string, shapeFingerprint: string): FoundSolid => ({
  objectName,
  label: objectName,
  typeId: 'Part::Box',
  shapeFingerprint,
  finishedSize: size(22, 140, 1400),
});

const findings = (over: Partial<ImportFindings> = {}): ImportFindings => ({
  parts: [],
  unlinkedSolids: [],
  duplicateIds: [],
  ...over,
});

function reconciled(plan: readonly PlanPart[], input: ImportFindings) {
  const result = reconcile(plan, input);
  if (result.status !== 'reconciled') throw new Error('expected a reconciliation, got the stop');
  return result;
}

const codesOf = (items: readonly { code: string }[]) => items.map((item) => item.code);

describe('empty inputs', () => {
  test('an empty plan and an empty model give nothing at all', () => {
    const result = reconciled([], findings());
    expect(result.counts).toEqual({
      unchanged: 0,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 0,
      unlinked: 0,
      missing: 0,
      identicalGroups: 0,
    });
  });

  test('an empty model makes every part of the plan missing', () => {
    const result = reconciled([planPart('P-001'), planPart('P-002')], findings());
    expect(codesOf(result.missing)).toEqual(['P-001', 'P-002']);
    expect(result.counts.missing).toBe(2);
    expect(result.missing[0]).toEqual({
      code: 'P-001',
      lastObjectName: 'Segment1',
      lastLabel: 'Ring segment 1',
      lastFinishedSize: size(45, 60, 473.427),
      suggestedSolids: [],
    });
  });
});

describe('to adopt', () => {
  test('a part with an ID the plan does not know, against an empty plan', () => {
    const result = reconciled(
      [],
      findings({ parts: [found('P-002'), found('P-001', { shapeFingerprint: 'v1:x' })] }),
    );
    expect(codesOf(result.toAdopt)).toEqual(['P-001', 'P-002']);
    expect(result.toAdopt[0]).toMatchObject({
      hasValidCode: true,
      objectName: 'Segment1',
      hints: { layer: 'wood', material: 'Oak, European', kind: 'part', note: null },
      problems: [],
      finishedSize: size(45, 60, 473.427),
    });
    expect(result.counts).toMatchObject({ toAdopt: 2, unchanged: 0, missing: 0 });
  });

  test('an ID that is not a part code is listed, marked as not adoptable', () => {
    const result = reconciled([], findings({ parts: [found(''), found('N-001'), found('P-001')] }));
    expect(result.toAdopt.map((p) => [p.code, p.hasValidCode])).toEqual([
      ['N-001', false],
      ['P-001', true],
      ['', false],
    ]);
  });

  test('does not apply to a part the plan knows', () => {
    const result = reconciled([planPart('P-001')], findings({ parts: [found('P-001')] }));
    expect(result.toAdopt).toEqual([]);
    expect(codesOf(result.unchanged)).toEqual(['P-001']);
  });
});

describe('unchanged', () => {
  test('both fingerprints equal: unchanged, whatever its name and label became', () => {
    const result = reconciled(
      [planPart('P-001')],
      findings({ parts: [found('P-001', { objectName: 'Renamed', label: 'New label' })] }),
    );
    expect(result.unchanged).toEqual([
      { code: 'P-001', objectName: 'Renamed', label: 'New label', finishedSize: size(45, 60, 473.427) },
    ]);
    expect(result.counts.unchanged).toBe(1);
  });

  test('does not apply when only the placement differs: that part moved', () => {
    const result = reconciled(
      [planPart('P-001')],
      findings({ parts: [found('P-001', { placementFingerprint: 'v1:p2' })] }),
    );
    expect(result.unchanged).toEqual([]);
    expect(codesOf(result.moved)).toEqual(['P-001']);
  });
});

describe('moved', () => {
  test('same shape moved: the distance and direction from the stored centre', () => {
    const result = reconciled(
      [planPart('P-001', { centreMm: [10, 20, 30] })],
      findings({ parts: [found('P-001', { placementFingerprint: 'v1:p2', centreMm: [13, 24, 30] })] }),
    );
    expect(result.moved).toHaveLength(1);
    const shift = result.moved[0]?.shift;
    expect(shift?.distanceMm).toBeCloseTo(5, 9);
    expect(shift?.direction?.[0]).toBeCloseTo(0.6, 9);
    expect(shift?.direction?.[1]).toBeCloseTo(0.8, 9);
    expect(shift?.direction?.[2]).toBeCloseTo(0, 9);
    expect(result.shapeChanged).toEqual([]);
  });

  test('turned in place: moved, a distance of 0 and no direction', () => {
    const result = reconciled(
      [planPart('P-001')],
      findings({ parts: [found('P-001', { placementFingerprint: 'v1:p2' })] }),
    );
    expect(result.moved[0]?.shift).toEqual({ distanceMm: 0, direction: null });
  });

  test('does not apply when the shape changed too: reshaped and moved is reshaped, with its centre shift', () => {
    const result = reconciled(
      [planPart('P-001', { centreMm: [0, 0, 0] })],
      findings({
        parts: [
          found('P-001', {
            shapeFingerprint: 'v1:longer',
            placementFingerprint: 'v1:p2',
            centreMm: [0, 0, 12],
            finishedSize: size(45, 60, 531.162),
            volumeMm3: 1100,
          }),
        ],
      }),
    );
    expect(result.moved).toEqual([]);
    expect(result.shapeChanged).toEqual([
      {
        code: 'P-001',
        objectName: 'Segment1',
        label: 'Ring segment 1',
        before: size(45, 60, 473.427),
        after: size(45, 60, 531.162),
        volumeBeforeMm3: 1000,
        volumeAfterMm3: 1100,
        centreShift: { distanceMm: 12, direction: [0, 0, 1] },
      },
    ]);
  });
});

describe('shape changed', () => {
  test('reshaped in place: shape changed whatever the placement says, centre shift 0', () => {
    const result = reconciled(
      [planPart('P-001')],
      findings({
        parts: [found('P-001', { shapeFingerprint: 'v1:thicker', finishedSize: size(50, 60, 473.427) })],
      }),
    );
    expect(result.shapeChanged).toHaveLength(1);
    expect(result.shapeChanged[0]).toMatchObject({
      before: size(45, 60, 473.427),
      after: size(50, 60, 473.427),
      centreShift: { distanceMm: 0, direction: null },
    });
    expect(result.counts).toMatchObject({ shapeChanged: 1, moved: 0, unchanged: 0 });
  });

  test('a part that lost its solid: shape changed, no size after, no centre shift', () => {
    const result = reconciled(
      [planPart('P-001')],
      findings({
        parts: [
          found('P-001', {
            shapeFingerprint: null,
            placementFingerprint: null,
            centreMm: null,
            finishedSize: null,
            volumeMm3: null,
          }),
        ],
      }),
    );
    expect(result.shapeChanged[0]).toMatchObject({
      before: size(45, 60, 473.427),
      after: null,
      centreShift: null,
    });
  });

  test('does not apply to a part without a solid then and now', () => {
    const none = { shapeFingerprint: null, placementFingerprint: null, centreMm: null, finishedSize: null };
    const result = reconciled([planPart('P-001', none)], findings({ parts: [found('P-001', none)] }));
    expect(codesOf(result.unchanged)).toEqual(['P-001']);
  });
});

describe('unlinked solids and missing parts', () => {
  test('unlinked solids, with those that share a shape named for each other', () => {
    const result = reconciled(
      [],
      findings({
        unlinkedSolids: [
          solid('Plank2', 'v1:plank'),
          solid('Globe', 'v1:globe'),
          solid('Plank1', 'v1:plank'),
          solid('Plank3', 'v1:plank'),
        ],
      }),
    );
    expect(result.unlinked.map((u) => [u.objectName, u.sameShapeAs])).toEqual([
      ['Globe', []],
      ['Plank1', ['Plank2', 'Plank3']],
      ['Plank2', ['Plank1', 'Plank3']],
      ['Plank3', ['Plank1', 'Plank2']],
    ]);
    expect(result.unlinked.every((u) => u.suggestedPartCodes.length === 0)).toBe(true);
    expect(result.counts.unlinked).toBe(4);
  });

  test('a missing part and an unlinked solid of the same shape are suggested to each other, nothing applied', () => {
    // A mirror image, or a rebuilt part: the fingerprints cannot tell, so it stays a suggestion.
    const result = reconciled(
      [planPart('P-003', { shapeFingerprint: 'v1:left-hand' })],
      findings({ unlinkedSolids: [solid('RightHand', 'v1:left-hand')] }),
    );
    expect(result.missing).toEqual([
      {
        code: 'P-003',
        lastObjectName: 'Segment1',
        lastLabel: 'Ring segment 1',
        lastFinishedSize: size(45, 60, 473.427),
        suggestedSolids: ['RightHand'],
      },
    ]);
    expect(result.unlinked[0]?.suggestedPartCodes).toEqual(['P-003']);
    expect(result.counts).toMatchObject({ missing: 1, unlinked: 1 });
  });

  test('a missing part with two equally matching solids: both suggested, neither chosen', () => {
    const result = reconciled(
      [planPart('P-003', { shapeFingerprint: 'v1:plank' })],
      findings({ unlinkedSolids: [solid('Plank1', 'v1:plank'), solid('Plank2', 'v1:plank')] }),
    );
    expect(result.missing[0]?.suggestedSolids).toEqual(['Plank1', 'Plank2']);
    expect(result.unlinked.map((u) => u.suggestedPartCodes)).toEqual([['P-003'], ['P-003']]);
  });

  test('no suggestion when the shapes differ, or when the part is not missing', () => {
    const result = reconciled(
      [planPart('P-001'), planPart('P-002', { shapeFingerprint: 'v1:other' })],
      findings({ parts: [found('P-001')], unlinkedSolids: [solid('Copy', 'v1:shape-segment')] }),
    );
    expect(result.missing).toEqual([
      {
        code: 'P-002',
        lastObjectName: 'Segment1',
        lastLabel: 'Ring segment 1',
        lastFinishedSize: size(45, 60, 473.427),
        suggestedSolids: [],
      },
    ]);
    expect(result.unlinked[0]?.suggestedPartCodes).toEqual([]);
  });
});

describe('the stop: one ID on two or more objects', () => {
  test('overrides every other finding, and keeps every duplicated ID with all its objects', () => {
    const result = reconcile(
      [planPart('P-001'), planPart('P-009')],
      findings({
        parts: [found('P-002')],
        unlinkedSolids: [solid('Globe', 'v1:globe')],
        duplicateIds: [
          { crafterId: 'P-008', objectNames: ['Profile2', 'Profile1'] },
          { crafterId: 'P-001', objectNames: ['Segment1', 'Segment2', 'Segment3'] },
        ],
      }),
    );
    expect(result).toEqual({
      status: 'stopped',
      duplicateIds: [
        { crafterId: 'P-001', objectNames: ['Segment1', 'Segment2', 'Segment3'] },
        { crafterId: 'P-008', objectNames: ['Profile1', 'Profile2'] },
      ],
    });
  });

  test('a repeat among the listed parts stops it too', () => {
    const result = reconcile(
      [],
      findings({ parts: [found('P-001', { objectName: 'A' }), found('P-001', { objectName: 'B' })] }),
    );
    expect(result).toEqual({
      status: 'stopped',
      duplicateIds: [{ crafterId: 'P-001', objectNames: ['A', 'B'] }],
    });
  });

  test('does not apply when every ID is on one object', () => {
    const result = reconcile(
      [],
      findings({ parts: [found('P-001', { objectName: 'A' }), found('P-002', { objectName: 'A' })] }),
    );
    expect(result.status).toBe('reconciled');
  });
});

describe('identical-part groups (guidelines 6.4)', () => {
  const segments = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      found(`P-00${String(i + 1)}`, { objectName: `Segment${String(i + 1)}` }),
    );

  test('parts with equal shape fingerprints are proposed as one group, in code order', () => {
    const result = reconciled(
      [],
      findings({ parts: [...segments(3), found('P-007', { shapeFingerprint: 'v1:canopy' })] }),
    );
    expect(result.identicalGroups).toEqual([
      { shapeFingerprint: 'v1:shape-segment', codes: ['P-001', 'P-002', 'P-003'], isConfirmed: false },
    ]);
    expect(result.counts.identicalGroups).toBe(1);
  });

  test('a group the plan already links to one leader is confirmed', () => {
    const plan = [planPart('P-001'), planPart('P-002', {}, 'P-001'), planPart('P-003', {}, 'P-001')];
    const result = reconciled(plan, findings({ parts: segments(3) }));
    expect(result.identicalGroups[0]?.isConfirmed).toBe(true);
  });

  test('is not confirmed while one member is unlinked to the leader or not in the plan', () => {
    const plan = [planPart('P-001'), planPart('P-002', {}, 'P-001')];
    expect(reconciled(plan, findings({ parts: segments(3) })).identicalGroups[0]?.isConfirmed).toBe(false);
  });

  test('an object whose ID is not a part code is left out of its group', () => {
    const result = reconciled(
      [],
      findings({ parts: [...segments(2), found('', { objectName: 'Segment3' })] }),
    );
    expect(result.identicalGroups[0]?.codes).toEqual(['P-001', 'P-002']);
  });

  test('no group for a shape found once, nor for parts without a solid', () => {
    const none = { shapeFingerprint: null, placementFingerprint: null };
    const result = reconciled(
      [],
      findings({ parts: [found('P-001'), found('P-002', none), found('P-003', none)] }),
    );
    expect(result.identicalGroups).toEqual([]);
  });
});

describe('every part and solid lands in exactly one case', () => {
  test('a mixed import', () => {
    const plan = [
      planPart('P-001'),
      planPart('P-002'),
      planPart('P-003'),
      planPart('P-004', { shapeFingerprint: 'v1:gone' }),
    ];
    const moved: Partial<PartGeometry> = { placementFingerprint: 'v1:p2', centreMm: [1, 0, 0] as Vector3 };
    const result = reconciled(
      plan,
      findings({
        parts: [
          found('P-001'),
          found('P-002', moved),
          found('P-003', { shapeFingerprint: 'v1:new' }),
          found('P-005'),
        ],
        unlinkedSolids: [solid('Loose', 'v1:gone')],
      }),
    );
    expect(result.counts).toEqual({
      unchanged: 1,
      shapeChanged: 1,
      moved: 1,
      toAdopt: 1,
      unlinked: 1,
      missing: 1,
      identicalGroups: 1,
    });
    expect(
      [result.unchanged, result.moved, result.shapeChanged, result.toAdopt, result.missing].map(codesOf),
    ).toEqual([['P-001'], ['P-002'], ['P-003'], ['P-005'], ['P-004']]);
  });
});

test('codes sort by number, not as text', () => {
  expect(['P-1000', 'P-999', 'P-010', 'N-001'].sort(compareCodes)).toEqual([
    'N-001',
    'P-010',
    'P-999',
    'P-1000',
  ]);
});
