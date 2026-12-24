/**
 * A part's record as the panel and the cut list read it (roadmap V1.9, FR-04, FR-05, FR-56; D13,
 * D14, D16, D17): pure functions, plain data in and out.
 *
 * The rules:
 * - **D16.** Grain direction and rough size apply only to a made part whose material is a wood.
 *   Elsewhere they are not shown and not required, and a stored value is ignored, not deleted.
 * - **D17.** With no choice made, the longest of the three measured sides is trusted as the grain
 *   direction only when it is at least twice the next. Otherwise the grain must be chosen.
 * - **The stored grain direction** is a unit vector in model axes. At every read it is matched
 *   against the part's three current directions by parallelism: the one whose angle to it is at
 *   most `grainMatchToleranceDeg` (1°), either sign. So a choice survives an import that reorders
 *   the sizes or changes them, as long as the part has not turned; when no current direction is
 *   parallel to it, the grain is "to choose again".
 * - **Length, width, thickness.** The length is the size along the grain, even when it is shorter
 *   than the width; the thickness is the smaller of the other two. Before the grain is known the
 *   three sizes are given smallest to largest and no length is named. Where grain does not apply
 *   the longest side is the length.
 * - **D14.** A part whose solid fills less than `boxFillThreshold` (a tenth) of its box is a band,
 *   ring or bent strip: its box is a footprint, not a size. Its length comes from a parameter of
 *   the model chosen by the owner, otherwise typed; until then it has no length. The typed length
 *   is the one size that is typed, and it says so wherever it shows.
 */
import type {
  FinishedDimensions,
  FinishedSize,
  Grain,
  LengthSource,
  MaterialRef,
  ParameterValue,
  PartCompletenessReason,
  ResolvedPart,
  RoughSize,
  RoughSizeConflict,
  RoughSizeState,
} from '@crafter/schema/api';
import { partCompletenessReasons } from '@crafter/schema/api';
import type { PartKind } from '@crafter/schema/closed-sets';
import type { Vector3 } from './reconcile.ts';

/** A stored grain direction matches a current one when they are this close in angle, either sign. */
export const grainMatchToleranceDeg = 1;

/** Below this share of its box filled by the solid, a part's box is not its size (D14). */
export const boxFillThreshold = 0.1;

/** D17: the longest side is trusted as the grain only when at least this many times the next. */
export const trustedGrainRatio = 2;

/** The owner's record of a part (a leader's, or a part on its own). Never a follower's. */
export interface PartRecord {
  readonly kind: PartKind | null;
  readonly material: MaterialRef | null;
  readonly grainDirection: Vector3 | null;
  readonly roughSize: RoughSize | null;
  readonly lengthParameterName: string | null;
  readonly typedLengthMm: number | null;
}

/** What the last import measured of a part. Null where the part has no solid. */
export interface ModelFacts {
  readonly finishedSize: FinishedSize | null;
  readonly volumeMm3: number | null;
  readonly shapeFingerprint: string | null;
}

/** A parameter of the last import, with its unit (`mm`, `deg` or none). */
export interface ModelParameter extends ParameterValue {
  readonly name: string;
}

const cosTolerance = Math.cos((grainMatchToleranceDeg * Math.PI) / 180);

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The vector scaled to length 1, or null for a zero or non-finite vector. */
export function unitVector(v: Vector3): Vector3 | null {
  const length = Math.hypot(v[0], v[1], v[2]);
  if (!Number.isFinite(length) || length === 0) return null;
  return [v[0] / length, v[1] / length, v[2] / length];
}

/**
 * The index of the axis parallel to `direction` within `grainMatchToleranceDeg`, either sign, or
 * null when none is. The closest wins; the three axes are perpendicular, so at most one can match.
 */
export function matchDirection(direction: Vector3, axes: FinishedSize['axes']): 0 | 1 | 2 | null {
  const unit = unitVector(direction);
  if (unit === null) return null;
  let best: 0 | 1 | 2 | null = null;
  let bestCos = cosTolerance;
  for (const index of [0, 1, 2] as const) {
    const axis = unitVector(axes[index]);
    if (axis === null) continue;
    const c = Math.abs(dot(unit, axis));
    if (c >= bestCos) {
      best = index;
      bestCos = c;
    }
  }
  return best;
}

/**
 * A grain direction carried from one part to a congruent one (an identical group, D22): the
 * direction of the same size index in the other part's axes, or null when the source has no
 * matching direction.
 */
export function transferGrainDirection(
  direction: Vector3 | null,
  from: FinishedSize | null,
  to: FinishedSize | null,
): Vector3 | null {
  if (direction === null || from === null || to === null) return null;
  const index = matchDirection(direction, from.axes);
  return index === null ? null : to.axes[index];
}

/** Volume over the box's volume; null without a measured solid. */
export function boxFillRatio(model: ModelFacts | null): number | null {
  if (model?.finishedSize == null || model.volumeMm3 === null) return null;
  const [a, b, c] = model.finishedSize.sizesMm;
  const box = a * b * c;
  return box > 0 ? model.volumeMm3 / box : null;
}

/** D14: whether the part's box is its size. A part with no measured solid counts as yes. */
export function isBoxTheSize(model: ModelFacts | null): boolean {
  const ratio = boxFillRatio(model);
  return ratio === null || ratio >= boxFillThreshold;
}

/** D16: grain and rough size apply to a made part whose material is a wood. */
export const hasGrainAndRoughSize = (record: PartRecord): boolean =>
  record.kind === 'made' && record.material?.isWood === true;

/** The parameter a length source names, if it exists and is a length. */
function lengthParameter(
  name: string,
  parameters: readonly ModelParameter[],
): { ok: true; valueMm: number } | { ok: false; reason: 'parameter-not-found' | 'parameter-not-a-length' } {
  const found = parameters.find((p) => p.name === name);
  if (found === undefined) return { ok: false, reason: 'parameter-not-found' };
  if (found.unit !== 'mm') return { ok: false, reason: 'parameter-not-a-length' };
  return { ok: true, valueMm: found.value };
}

function lengthSourceOf(record: PartRecord, model: ModelFacts | null): LengthSource {
  const isBox = isBoxTheSize(model);
  const source: LengthSource['source'] = isBox
    ? 'box'
    : record.lengthParameterName !== null
      ? 'parameter'
      : record.typedLengthMm !== null
        ? 'typed'
        : 'none';
  return {
    isBoxTheSize: isBox,
    boxFillRatio: boxFillRatio(model),
    source,
    parameterName: record.lengthParameterName,
    typedLengthMm: record.typedLengthMm,
  };
}

function grainOf(record: PartRecord, size: FinishedSize | null, isBox: boolean): Grain {
  if (record.kind !== 'made') return { state: 'not-applicable', why: 'not-made' };
  if (record.material === null) return { state: 'material-unknown' };
  if (!record.material.isWood) return { state: 'not-applicable', why: 'not-wood' };
  if (size === null) return { state: 'no-geometry' };
  if (!isBox) return { state: 'along-length' };
  if (record.grainDirection !== null) {
    const index = matchDirection(record.grainDirection, size.axes);
    if (index === null) {
      const [x, y, z] = record.grainDirection;
      return { state: 'to-choose-again', storedDirection: [x, y, z] };
    }
    return { state: 'chosen', sizeIndex: index, direction: size.axes[index], lengthMm: size.sizesMm[index] };
  }
  const [, next, longest] = size.sizesMm;
  if (next > 0 && longest >= trustedGrainRatio * next) {
    return { state: 'default', sizeIndex: 2, direction: size.axes[2], lengthMm: longest };
  }
  return { state: 'to-choose' };
}

/** Thickness, width and length with the length at `lengthIndex`: the other two, smaller first. */
function measuredAlong(
  sizes: FinishedSize['sizesMm'],
  lengthIndex: number,
  lengthAlong: 'grain' | 'longest',
): FinishedDimensions {
  const others = ([0, 1, 2] as const).filter((i) => i !== lengthIndex).map((i) => sizes[i]);
  const length = sizes[lengthIndex === 0 ? 0 : lengthIndex === 1 ? 1 : 2];
  const [a = 0, b = 0] = others;
  return {
    kind: 'measured',
    thicknessMm: Math.min(a, b),
    widthMm: Math.max(a, b),
    lengthMm: length,
    lengthAlong,
  };
}

function dimensionsOf(
  record: PartRecord,
  size: FinishedSize | null,
  grain: Grain,
  lengthSource: LengthSource,
  parameters: readonly ModelParameter[],
): { dimensions: FinishedDimensions; parameterMissing: boolean } {
  if (size === null) return { dimensions: { kind: 'no-geometry' }, parameterMissing: false };
  if (!lengthSource.isBoxTheSize) {
    if (record.lengthParameterName !== null) {
      const parameter = lengthParameter(record.lengthParameterName, parameters);
      if (!parameter.ok) {
        return { dimensions: { kind: 'no-length', boxSizesMm: size.sizesMm }, parameterMissing: true };
      }
      return {
        dimensions: {
          kind: 'length-only',
          lengthMm: parameter.valueMm,
          source: 'parameter',
          parameterName: record.lengthParameterName,
          boxSizesMm: size.sizesMm,
        },
        parameterMissing: false,
      };
    }
    if (record.typedLengthMm !== null) {
      return {
        dimensions: {
          kind: 'length-only',
          lengthMm: record.typedLengthMm,
          source: 'typed',
          parameterName: null,
          boxSizesMm: size.sizesMm,
        },
        parameterMissing: false,
      };
    }
    return { dimensions: { kind: 'no-length', boxSizesMm: size.sizesMm }, parameterMissing: false };
  }
  switch (grain.state) {
    case 'default':
    case 'chosen':
      return { dimensions: measuredAlong(size.sizesMm, grain.sizeIndex, 'grain'), parameterMissing: false };
    case 'to-choose':
    case 'to-choose-again':
      return { dimensions: { kind: 'unordered', sizesMm: size.sizesMm }, parameterMissing: false };
    case 'not-applicable':
    case 'material-unknown':
    case 'no-geometry':
    case 'along-length':
      return { dimensions: measuredAlong(size.sizesMm, 2, 'longest'), parameterMissing: false };
  }
}

/** Every direction in which `rough` is smaller than the finished dimensions it can be compared with. */
export function roughSizeConflicts(rough: RoughSize, dimensions: FinishedDimensions): RoughSizeConflict[] {
  const conflicts: RoughSizeConflict[] = [];
  const check = (direction: RoughSizeConflict['direction'], roughMm: number, finishedMm: number) => {
    // A thousandth of a millimetre, the precision the import's sizes are compared at.
    if (roughMm < finishedMm - 0.001) conflicts.push({ direction, roughMm, finishedMm });
  };
  switch (dimensions.kind) {
    case 'measured':
      check('thickness', rough.thicknessMm, dimensions.thicknessMm);
      check('width', rough.widthMm, dimensions.widthMm);
      check('length', rough.lengthMm, dimensions.lengthMm);
      break;
    case 'length-only':
      check('length', rough.lengthMm, dimensions.lengthMm);
      break;
    case 'unordered':
    case 'no-length':
    case 'no-geometry':
      break;
  }
  return conflicts;
}

function roughSizeOf(record: PartRecord, applies: boolean, dimensions: FinishedDimensions): RoughSizeState {
  if (record.kind === 'made' && record.material === null) return { state: 'material-unknown' };
  if (!applies) return { state: 'not-applicable' };
  if (record.roughSize === null) return { state: 'not-entered' };
  return {
    state: 'entered',
    size: record.roughSize,
    conflicts: roughSizeConflicts(record.roughSize, dimensions),
  };
}

/** Orders reasons as the closed set does and drops repeats. */
export function orderedReasons(reasons: Iterable<PartCompletenessReason>): PartCompletenessReason[] {
  const set = new Set(reasons);
  return partCompletenessReasons.filter((reason) => set.has(reason));
}

/**
 * The record and the model together: grain, dimensions, rough size, length source, what is ignored
 * and what is missing. For a follower, pass its leader's record and the leader's model facts: a
 * follower has no record of its own, and the cut list adds the follower's own checks.
 */
export function resolvePart(
  record: PartRecord,
  model: ModelFacts | null,
  parameters: readonly ModelParameter[],
): ResolvedPart {
  const size = model?.finishedSize ?? null;
  const applies = hasGrainAndRoughSize(record);
  const lengthSource = lengthSourceOf(record, model);
  const grain = grainOf(record, size, lengthSource.isBoxTheSize);
  const { dimensions, parameterMissing } = dimensionsOf(record, size, grain, lengthSource, parameters);
  const roughSize = roughSizeOf(record, applies, dimensions);

  const ignoredValues: ResolvedPart['ignoredValues'] = [];
  const grainUsed = grain.state === 'chosen' || grain.state === 'to-choose-again';
  if (record.grainDirection !== null && !grainUsed) ignoredValues.push('grain-direction');
  if (record.roughSize !== null && roughSize.state !== 'entered') ignoredValues.push('rough-size');
  if ((record.lengthParameterName !== null || record.typedLengthMm !== null) && lengthSource.isBoxTheSize) {
    ignoredValues.push('length-source');
  }

  const missing: PartCompletenessReason[] = [];
  // Only a part on the cut list needs anything (D13); one with no kind may belong there.
  if (record.kind === null) missing.push('kind-not-set');
  if (record.kind === 'made' || record.kind === null) {
    if (size === null) missing.push('no-geometry');
    if (record.kind === 'made' && record.material === null) missing.push('no-material');
    if (grain.state === 'to-choose') missing.push('grain-not-chosen');
    if (grain.state === 'to-choose-again') missing.push('grain-to-choose-again');
    if (dimensions.kind === 'no-length')
      missing.push(parameterMissing ? 'length-parameter-missing' : 'no-length');
    if (roughSize.state === 'entered' && roughSize.conflicts.length > 0) missing.push('rough-size-too-small');
  }
  const ordered = orderedReasons(missing);
  return {
    hasGrainAndRoughSize: applies,
    grain,
    dimensions,
    roughSize,
    lengthSource,
    ignoredValues,
    missing: ordered,
    isComplete: ordered.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Validating an edit. Each returns the value to store, or why it is refused.
// ---------------------------------------------------------------------------

export type GrainDirectionCheck =
  | { readonly ok: true; readonly direction: Vector3 | null; readonly sizeIndex: 0 | 1 | 2 | null }
  | { readonly ok: false; readonly reason: 'grain-not-applicable' | 'no-geometry' | 'not-a-part-direction' };

/**
 * Setting the grain direction (D16, D17): only on a made wood part whose box is its size, and only
 * to one of its three current directions, within the match tolerance. The current axis is what is
 * stored, so a direction a client rounded does not drift. Null clears the choice.
 */
export function checkGrainDirection(
  record: PartRecord,
  model: ModelFacts | null,
  direction: Vector3 | null,
): GrainDirectionCheck {
  if (direction === null) return { ok: true, direction: null, sizeIndex: null };
  if (!hasGrainAndRoughSize(record)) return { ok: false, reason: 'grain-not-applicable' };
  const size = model?.finishedSize ?? null;
  if (size === null) return { ok: false, reason: 'no-geometry' };
  if (!isBoxTheSize(model)) return { ok: false, reason: 'grain-not-applicable' };
  const index = matchDirection(direction, size.axes);
  if (index === null) return { ok: false, reason: 'not-a-part-direction' };
  return { ok: true, direction: size.axes[index], sizeIndex: index };
}

export type RoughSizeCheck =
  | { readonly ok: true; readonly roughSize: RoughSize | null }
  | {
      readonly ok: false;
      readonly reason: 'rough-size-not-applicable' | 'grain-not-determined' | 'no-geometry';
    }
  | {
      readonly ok: false;
      readonly reason: 'rough-smaller-than-finished';
      readonly conflicts: readonly RoughSizeConflict[];
    };

/**
 * Setting the rough size (D16): only on a made wood part, only once the length can be told from the
 * width (the grain is known, or the part is length-only), and never smaller than the finished size
 * in any direction. Null clears it.
 */
export function checkRoughSize(
  record: PartRecord,
  model: ModelFacts | null,
  parameters: readonly ModelParameter[],
  rough: RoughSize | null,
): RoughSizeCheck {
  if (rough === null) return { ok: true, roughSize: null };
  if (!hasGrainAndRoughSize(record)) return { ok: false, reason: 'rough-size-not-applicable' };
  const { dimensions } = resolvePart(record, model, parameters);
  switch (dimensions.kind) {
    case 'no-geometry':
      return { ok: false, reason: 'no-geometry' };
    case 'unordered':
    case 'no-length':
      return { ok: false, reason: 'grain-not-determined' };
    case 'measured':
    case 'length-only': {
      const conflicts = roughSizeConflicts(rough, dimensions);
      if (conflicts.length > 0) return { ok: false, reason: 'rough-smaller-than-finished', conflicts };
      return { ok: true, roughSize: rough };
    }
  }
}

export type LengthSourceRequest =
  | { readonly kind: 'box' }
  | { readonly kind: 'parameter'; readonly parameterName: string }
  | { readonly kind: 'typed'; readonly lengthMm: number };

export type LengthSourceCheck =
  | { readonly ok: true; readonly lengthParameterName: string | null; readonly typedLengthMm: number | null }
  | {
      readonly ok: false;
      readonly reason: 'no-geometry' | 'box-is-its-size' | 'parameter-not-found' | 'parameter-not-a-length';
    };

/**
 * Setting where the length comes from (D14): a parameter or a typed length only on a part whose box
 * is not its size; the parameter must exist in the last import and be in millimetres. `box` clears
 * both, on any part.
 */
export function checkLengthSource(
  model: ModelFacts | null,
  parameters: readonly ModelParameter[],
  source: LengthSourceRequest,
): LengthSourceCheck {
  if (source.kind === 'box') return { ok: true, lengthParameterName: null, typedLengthMm: null };
  if (model?.finishedSize == null) return { ok: false, reason: 'no-geometry' };
  if (isBoxTheSize(model)) return { ok: false, reason: 'box-is-its-size' };
  switch (source.kind) {
    case 'parameter': {
      const found = lengthParameter(source.parameterName, parameters);
      if (!found.ok) return found;
      return { ok: true, lengthParameterName: source.parameterName, typedLengthMm: null };
    }
    case 'typed':
      return { ok: true, lengthParameterName: null, typedLengthMm: source.lengthMm };
  }
}
