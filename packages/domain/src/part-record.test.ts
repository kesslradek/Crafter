// The part's record (roadmap V1.9; D14, D16, D17), on plain data. Each rule with a case where it
// applies and one where it just does not.
import type { FinishedSize, MaterialRef } from '@crafter/schema/api';
import { describe, expect, test } from 'vitest';
import {
  boxFillRatio,
  checkGrainDirection,
  checkLengthSource,
  checkRoughSize,
  isBoxTheSize,
  matchDirection,
  resolvePart,
  transferGrainDirection,
  type ModelFacts,
  type ModelParameter,
  type PartRecord,
} from './part-record.ts';

const oak: MaterialRef = { code: 'oak', name: 'Oak, European', isWood: true };
const aluminium: MaterialRef = { code: 'aluminium', name: 'Aluminium, anodised', isWood: false };

const record = (values: Partial<PartRecord> = {}): PartRecord => ({
  kind: 'made',
  material: oak,
  grainDirection: null,
  roughSize: null,
  lengthParameterName: null,
  typedLengthMm: null,
  ...values,
});

const axesZ = [
  [0, 0, 1],
  [0, 1, 0],
  [1, 0, 0],
] as const;
const size = (
  sizesMm: [number, number, number],
  axes: FinishedSize['axes'] = axesZ.map((a) => [...a]) as FinishedSize['axes'],
): FinishedSize => ({ sizesMm, axes });
const model = (
  finishedSize: FinishedSize | null,
  volumeMm3: number | null,
  shapeFingerprint = 'v1:a',
): ModelFacts => ({
  finishedSize,
  volumeMm3,
  shapeFingerprint,
});

// A ring segment of the hex pendant: 45 × 60 × 473.4, 939,753 mm³ (fills 74 % of its box).
const segment = model(size([45, 60, 473.427]), 939_753);
// The canopy: 30 × 200 × 230.9 (D17 refuses the default).
const canopy = model(size([30, 200, 230.94]), 870_270);
// The LED strip: its box is the band it forms, 10 × 597 × 689.4, 30,943 mm³ (0.75 %).
const ledStrip = model(size([10, 597, 689.356]), 30_943);
const params: ModelParameter[] = [
  { name: 'led_len', value: 2068.07, unit: 'mm' },
  { name: 'seg_len', value: 473.427, unit: 'mm' },
  { name: 'angle', value: 60, unit: 'deg' },
  { name: 'count', value: 6, unit: null },
];

describe('grain and rough size apply only to a made wood part (D16)', () => {
  test('a made oak part has both', () => {
    const resolved = resolvePart(record(), segment, params);
    expect(resolved.hasGrainAndRoughSize).toBe(true);
    expect(resolved.roughSize).toEqual({ state: 'not-entered' });
  });

  test('a made aluminium part has neither; a stored value is ignored, not lost', () => {
    const r = record({
      material: aluminium,
      grainDirection: [0, 1, 0],
      roughSize: { thicknessMm: 1, widthMm: 1, lengthMm: 1 },
    });
    const resolved = resolvePart(r, segment, params);
    expect(resolved.hasGrainAndRoughSize).toBe(false);
    expect(resolved.grain).toEqual({ state: 'not-applicable', why: 'not-wood' });
    expect(resolved.roughSize).toEqual({ state: 'not-applicable' });
    expect(resolved.ignoredValues).toEqual(['grain-direction', 'rough-size']);
    expect(resolved.dimensions).toEqual({
      kind: 'measured',
      thicknessMm: 45,
      widthMm: 60,
      lengthMm: 473.427,
      lengthAlong: 'longest',
    });
    expect(resolved.isComplete).toBe(true);
  });

  test('a bought oak part has neither, and needs nothing', () => {
    const resolved = resolvePart(record({ kind: 'bought' }), canopy, params);
    expect(resolved.grain).toEqual({ state: 'not-applicable', why: 'not-made' });
    expect(resolved.missing).toEqual([]);
  });

  test('a made part with no material: not known yet, and incomplete for that only', () => {
    const resolved = resolvePart(record({ material: null }), canopy, params);
    expect(resolved.grain).toEqual({ state: 'material-unknown' });
    expect(resolved.roughSize).toEqual({ state: 'material-unknown' });
    expect(resolved.missing).toEqual(['no-material']);
  });
});

describe('the default grain is trusted only at twice the next side (D17)', () => {
  test('473.4 against 60: the longest is the grain, length along it', () => {
    const resolved = resolvePart(record(), segment, params);
    expect(resolved.grain).toEqual({
      state: 'default',
      sizeIndex: 2,
      direction: [1, 0, 0],
      lengthMm: 473.427,
    });
    expect(resolved.dimensions).toEqual({
      kind: 'measured',
      thicknessMm: 45,
      widthMm: 60,
      lengthMm: 473.427,
      lengthAlong: 'grain',
    });
    expect(resolved.isComplete).toBe(true);
  });

  test('exactly twice is enough', () => {
    expect(resolvePart(record(), model(size([10, 100, 200]), 200_000), params).grain.state).toBe('default');
  });

  test('230.9 against 200: must be chosen; the sizes stay smallest to largest, no length named', () => {
    const resolved = resolvePart(record(), canopy, params);
    expect(resolved.grain).toEqual({ state: 'to-choose' });
    expect(resolved.dimensions).toEqual({ kind: 'unordered', sizesMm: [30, 200, 230.94] });
    expect(resolved.missing).toEqual(['grain-not-chosen']);
  });

  test('a choice along the 200 mm side makes it the length, shorter than the width', () => {
    const resolved = resolvePart(record({ grainDirection: [0, -1, 0] }), canopy, params);
    expect(resolved.grain).toMatchObject({ state: 'chosen', sizeIndex: 1, lengthMm: 200 });
    expect(resolved.dimensions).toEqual({
      kind: 'measured',
      thicknessMm: 30,
      widthMm: 230.94,
      lengthMm: 200,
      lengthAlong: 'grain',
    });
    expect(resolved.isComplete).toBe(true);
  });
});

describe('a stored grain direction is matched by parallelism within 1°', () => {
  test('it follows its direction when the sizes are reordered', () => {
    // The 45 mm side grows to 70 mm: the vertical is now the middle size.
    const taller = model(
      size(
        [60, 70, 473.4],
        [
          [0, 1, 0],
          [0, 0, 1],
          [1, 0, 0],
        ],
      ),
      1_500_000,
    );
    const resolved = resolvePart(record({ grainDirection: [0, 0, 1] }), taller, params);
    expect(resolved.grain).toMatchObject({ state: 'chosen', sizeIndex: 1, lengthMm: 70 });
    expect(resolved.dimensions).toMatchObject({ thicknessMm: 60, widthMm: 473.4, lengthMm: 70 });
  });

  test('half a degree off still matches; two degrees off does not', () => {
    const half = (0.5 * Math.PI) / 180;
    const two = (2 * Math.PI) / 180;
    expect(
      matchDirection(
        [Math.cos(half), Math.sin(half), 0],
        segment.finishedSize?.axes ?? (axesZ.map((a) => [...a]) as FinishedSize['axes']),
      ),
    ).toBe(2);
    expect(
      matchDirection(
        [Math.cos(two), Math.sin(two), 0],
        segment.finishedSize?.axes ?? (axesZ.map((a) => [...a]) as FinishedSize['axes']),
      ),
    ).toBeNull();
  });

  test('a part turned so no direction matches: to choose again, and incomplete', () => {
    const turn = (15 * Math.PI) / 180;
    const turned = model(
      size(
        [30, 200, 230.94],
        [
          [0, 0, 1],
          [-Math.sin(turn), Math.cos(turn), 0],
          [Math.cos(turn), Math.sin(turn), 0],
        ],
      ),
      870_270,
    );
    const resolved = resolvePart(record({ grainDirection: [1, 0, 0] }), turned, params);
    expect(resolved.grain).toEqual({ state: 'to-choose-again', storedDirection: [1, 0, 0] });
    expect(resolved.dimensions.kind).toBe('unordered');
    expect(resolved.missing).toEqual(['grain-to-choose-again']);
  });

  test('carried to a congruent part by size index', () => {
    const other = size(
      [45, 60, 473.427],
      [
        [0, 0, 1],
        [0.866, -0.5, 0],
        [0.5, 0.866, 0],
      ],
    );
    expect(transferGrainDirection([1, 0, 0], segment.finishedSize, other)).toEqual([0.5, 0.866, 0]);
    expect(transferGrainDirection([0.7, 0.7, 0], segment.finishedSize, other)).toBeNull();
    expect(transferGrainDirection(null, segment.finishedSize, other)).toBeNull();
  });
});

describe('a box that is not the size takes its length from the record (D14)', () => {
  test('the LED strip fills under a tenth of its box; a ring segment does not', () => {
    expect(boxFillRatio(ledStrip)).toBeCloseTo(0.0075, 4);
    expect(isBoxTheSize(ledStrip)).toBe(false);
    expect(isBoxTheSize(segment)).toBe(true);
    expect(isBoxTheSize(null)).toBe(true);
  });

  test('with nothing chosen it has no length, and is incomplete', () => {
    const resolved = resolvePart(record({ material: null }), ledStrip, params);
    expect(resolved.dimensions).toEqual({ kind: 'no-length', boxSizesMm: [10, 597, 689.356] });
    expect(resolved.missing).toEqual(['no-material', 'no-length']);
    expect(resolved.lengthSource).toMatchObject({ isBoxTheSize: false, source: 'none' });
  });

  test('from a parameter: led_len, read again at every import', () => {
    const resolved = resolvePart(
      record({ material: aluminium, lengthParameterName: 'led_len' }),
      ledStrip,
      params,
    );
    expect(resolved.dimensions).toEqual({
      kind: 'length-only',
      lengthMm: 2068.07,
      source: 'parameter',
      parameterName: 'led_len',
      boxSizesMm: [10, 597, 689.356],
    });
    expect(resolved.isComplete).toBe(true);
  });

  test('typed, and marked as typed', () => {
    const resolved = resolvePart(record({ material: aluminium, typedLengthMm: 2100 }), ledStrip, params);
    expect(resolved.dimensions).toMatchObject({
      kind: 'length-only',
      lengthMm: 2100,
      source: 'typed',
      parameterName: null,
    });
  });

  test('a parameter that left the model, or is no length: incomplete, never guessed', () => {
    for (const name of ['gone', 'angle']) {
      const resolved = resolvePart(
        record({ material: aluminium, lengthParameterName: name }),
        ledStrip,
        params,
      );
      expect(resolved.dimensions.kind).toBe('no-length');
      expect(resolved.missing).toEqual(['length-parameter-missing']);
    }
  });

  test('on a part whose box is its size a stored length source is ignored', () => {
    const resolved = resolvePart(record({ lengthParameterName: 'seg_len' }), segment, params);
    expect(resolved.dimensions).toMatchObject({ kind: 'measured', lengthMm: 473.427 });
    expect(resolved.ignoredValues).toEqual(['length-source']);
  });

  test('a wood strip of this kind has its grain along its length', () => {
    const resolved = resolvePart(record({ typedLengthMm: 2100 }), ledStrip, params);
    expect(resolved.grain).toEqual({ state: 'along-length' });
  });
});

describe('completeness', () => {
  test('no geometry: missing from the import', () => {
    expect(resolvePart(record(), null, params).missing).toEqual(['no-geometry']);
    expect(resolvePart(record({ kind: 'bought' }), null, params).missing).toEqual([]);
  });

  test('no kind: the reason, whatever else (the schema never stores it on a leader)', () => {
    expect(resolvePart(record({ kind: null, material: null }), segment, params).missing).toEqual([
      'kind-not-set',
    ]);
  });

  test('a rough size smaller than the finished size now: incomplete', () => {
    const resolved = resolvePart(
      record({ roughSize: { thicknessMm: 50, widthMm: 55, lengthMm: 500 } }),
      segment,
      params,
    );
    expect(resolved.roughSize).toEqual({
      state: 'entered',
      size: { thicknessMm: 50, widthMm: 55, lengthMm: 500 },
      conflicts: [{ direction: 'width', roughMm: 55, finishedMm: 60 }],
    });
    expect(resolved.missing).toEqual(['rough-size-too-small']);
  });

  test('a rough size not entered is not incomplete', () => {
    expect(resolvePart(record(), segment, params).isComplete).toBe(true);
  });
});

describe('validating an edit', () => {
  test('grain: one of the three directions, stored as the current axis', () => {
    expect(checkGrainDirection(record(), canopy, [0, 0.99999, 0.0001])).toEqual({
      ok: true,
      direction: [0, 1, 0],
      sizeIndex: 1,
    });
    expect(checkGrainDirection(record(), canopy, [0.7, 0.7, 0])).toEqual({
      ok: false,
      reason: 'not-a-part-direction',
    });
    expect(checkGrainDirection(record({ material: aluminium }), canopy, [1, 0, 0])).toEqual({
      ok: false,
      reason: 'grain-not-applicable',
    });
    expect(checkGrainDirection(record(), ledStrip, [1, 0, 0])).toEqual({
      ok: false,
      reason: 'grain-not-applicable',
    });
    expect(checkGrainDirection(record(), null, [1, 0, 0])).toEqual({ ok: false, reason: 'no-geometry' });
    expect(checkGrainDirection(record({ material: aluminium }), canopy, null)).toEqual({
      ok: true,
      direction: null,
      sizeIndex: null,
    });
  });

  test('rough size: refused smaller in any direction, with the direction and both figures', () => {
    expect(
      checkRoughSize(record(), segment, params, { thicknessMm: 50, widthMm: 55, lengthMm: 470 }),
    ).toEqual({
      ok: false,
      reason: 'rough-smaller-than-finished',
      conflicts: [
        { direction: 'width', roughMm: 55, finishedMm: 60 },
        { direction: 'length', roughMm: 470, finishedMm: 473.427 },
      ],
    });
    expect(
      checkRoughSize(record(), segment, params, { thicknessMm: 50, widthMm: 65, lengthMm: 500 }),
    ).toEqual({
      ok: true,
      roughSize: { thicknessMm: 50, widthMm: 65, lengthMm: 500 },
    });
    // Equal to the finished size is allowed.
    expect(
      checkRoughSize(record(), segment, params, { thicknessMm: 45, widthMm: 60, lengthMm: 473.427 }).ok,
    ).toBe(true);
  });

  test('rough size: only on a made wood part, only once the grain is known', () => {
    const rough = { thicknessMm: 35, widthMm: 210, lengthMm: 250 };
    expect(checkRoughSize(record(), canopy, params, rough)).toEqual({
      ok: false,
      reason: 'grain-not-determined',
    });
    expect(checkRoughSize(record({ grainDirection: [1, 0, 0] }), canopy, params, rough).ok).toBe(true);
    expect(checkRoughSize(record({ material: aluminium }), canopy, params, rough)).toEqual({
      ok: false,
      reason: 'rough-size-not-applicable',
    });
    expect(checkRoughSize(record(), null, params, rough)).toEqual({ ok: false, reason: 'no-geometry' });
    expect(checkRoughSize(record({ material: aluminium }), canopy, params, null)).toEqual({
      ok: true,
      roughSize: null,
    });
  });

  test('length source: a parameter in mm or a typed length, only where the box is not the size', () => {
    expect(checkLengthSource(ledStrip, params, { kind: 'parameter', parameterName: 'led_len' })).toEqual({
      ok: true,
      lengthParameterName: 'led_len',
      typedLengthMm: null,
    });
    expect(checkLengthSource(ledStrip, params, { kind: 'parameter', parameterName: 'gone' })).toEqual({
      ok: false,
      reason: 'parameter-not-found',
    });
    expect(checkLengthSource(ledStrip, params, { kind: 'parameter', parameterName: 'count' })).toEqual({
      ok: false,
      reason: 'parameter-not-a-length',
    });
    expect(checkLengthSource(segment, params, { kind: 'typed', lengthMm: 480 })).toEqual({
      ok: false,
      reason: 'box-is-its-size',
    });
    expect(checkLengthSource(segment, params, { kind: 'parameter', parameterName: 'seg_len' })).toEqual({
      ok: false,
      reason: 'box-is-its-size',
    });
    expect(checkLengthSource(null, params, { kind: 'typed', lengthMm: 480 })).toEqual({
      ok: false,
      reason: 'no-geometry',
    });
    expect(checkLengthSource(segment, params, { kind: 'box' })).toEqual({
      ok: true,
      lengthParameterName: null,
      typedLengthMm: null,
    });
  });
});
