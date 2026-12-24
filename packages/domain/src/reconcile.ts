/**
 * Reconciling an import with the plan (guidelines 7.4, roadmap V1.3, FR-61): a pure function,
 * plain data in, plain data out. No database, no bridge, no Node API.
 *
 * In: the plan's parts, each with the geometry stored when it was last reconciled, and what the
 * last import found. Out: every part and every unlinked solid sorted into exactly one case, the
 * proposed identical-part groups, and the counts; or, overriding all of it, the stop when one ID
 * is on two or more objects.
 *
 * The rules that guidelines 7.4 leaves open, as roadmap V1 decided them:
 * - A model part with an ID the plan does not know is "to adopt" (a first import of a model that
 *   already carries IDs).
 * - A different shape fingerprint is "shape changed", whatever the placement says. The same
 *   shape with a different placement fingerprint is "moved", with the distance from the stored
 *   centre. A part both reshaped and moved is "shape changed", with its centre shift as a figure.
 * - A missing part and an unlinked solid with equal shape fingerprints are suggested to each
 *   other (D9). A mirror image has the same fingerprint, so this is only ever a suggestion.
 * - An unlinked solid is listed at every import (D8); nothing remembers it.
 */
import { codePrefixByObjectType, planObjectCodePattern } from '@crafter/schema/closed-sets';
import type {
  DuplicateId,
  FinishedSize,
  IdenticalGroup,
  MissingPart,
  MovedPart,
  PartToAdopt,
  ReconciledPart,
  Reconciliation,
  ShapeChangedPart,
  Shift,
  UnchangedPart,
  UnlinkedSolidFinding,
} from '@crafter/schema/api';

export type Vector3 = readonly [number, number, number];

/** A part's geometry: as stored at the last reconciliation, or as the import found it. Millimetres, model axes. */
export interface PartGeometry {
  readonly objectName: string;
  readonly label: string;
  /** Null when the object had no solid (guidelines 7.1). */
  readonly shapeFingerprint: string | null;
  readonly placementFingerprint: string | null;
  readonly volumeMm3: number | null;
  readonly centreMm: Vector3 | null;
  readonly finishedSize: FinishedSize | null;
}

/** A part of the plan, by code. */
export interface PlanPart {
  readonly code: string;
  /** The code of the part it is identical to (guidelines 6.4), or null. */
  readonly sameAsCode: string | null;
  /** What it looked like when last reconciled; null if never recorded. */
  readonly stored: PartGeometry | null;
}

/** An object in the model that carries a `CrafterId`. */
export interface FoundPart extends PartGeometry {
  readonly crafterId: string;
  readonly problems: readonly string[];
  readonly hints: {
    readonly layer: string | null;
    readonly material: string | null;
    readonly kind: string | null;
    readonly note: string | null;
  };
}

/** A solid with no `CrafterId` that looks like a part. */
export interface FoundSolid {
  readonly objectName: string;
  readonly label: string;
  /** FreeCAD's type, `Part::Box`: for a person, never identity. */
  readonly typeId: string;
  readonly shapeFingerprint: string;
  readonly finishedSize: FinishedSize | null;
}

/** What the last import found. */
export interface ImportFindings {
  readonly parts: readonly FoundPart[];
  readonly unlinkedSolids: readonly FoundSolid[];
  /** IDs the import reported on several objects. Repeats within `parts` are found here too. */
  readonly duplicateIds: readonly DuplicateId[];
}

const codePattern = /^([A-Z]+)-(\d+)$/;

/** Orders codes by prefix, then by number (`P-999` before `P-1000`); others last, as text. */
export function compareCodes(a: string, b: string): number {
  const ma = codePattern.exec(a);
  const mb = codePattern.exec(b);
  if (ma !== null && mb !== null) {
    const [, pa = '', na = ''] = ma;
    const [, pb = '', nb = ''] = mb;
    if (pa !== pb) return pa < pb ? -1 : 1;
    return Number(na) - Number(nb);
  }
  if (ma !== null) return -1;
  if (mb !== null) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A part code such as `P-001`: what a `CrafterId` must be (guidelines 6.3). */
export const isPartCode = (id: string): boolean =>
  planObjectCodePattern.test(id) && id.startsWith(`${codePrefixByObjectType.part}-`);

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** How far and which way `from` moved to reach `to`; null when either is unknown. */
export function shiftBetween(from: Vector3 | null, to: Vector3 | null): Shift | null {
  if (from === null || to === null) return null;
  const vector = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
  const distanceMm = Math.hypot(...vector);
  return {
    distanceMm,
    direction:
      distanceMm === 0 ? null : [vector[0] / distanceMm, vector[1] / distanceMm, vector[2] / distanceMm],
  };
}

/** Every ID on two or more objects: those the import reported, and repeats among the parts it listed. */
function duplicatesOf(findings: ImportFindings): DuplicateId[] {
  const objects = new Map<string, Set<string>>();
  for (const duplicate of findings.duplicateIds) {
    const names = objects.get(duplicate.crafterId) ?? new Set<string>();
    for (const name of duplicate.objectNames) names.add(name);
    objects.set(duplicate.crafterId, names);
  }
  const seen = new Map<string, string[]>();
  for (const part of findings.parts)
    seen.set(part.crafterId, [...(seen.get(part.crafterId) ?? []), part.objectName]);
  for (const [crafterId, names] of seen) {
    if (names.length < 2) continue;
    const all = objects.get(crafterId) ?? new Set<string>();
    for (const name of names) all.add(name);
    objects.set(crafterId, all);
  }
  return [...objects]
    .filter(([, names]) => names.size >= 2)
    .map(([crafterId, names]) => ({ crafterId, objectNames: [...names].sort(byText) }))
    .sort((a, b) => compareCodes(a.crafterId, b.crafterId));
}

const finding = (code: string, found: FoundPart): ReconciledPart => ({
  code,
  objectName: found.objectName,
  label: found.label,
});

/** Sorts the last import against the plan. See the module comment for the rules. */
export function reconcile(plan: readonly PlanPart[], findings: ImportFindings): Reconciliation {
  const duplicateIds = duplicatesOf(findings);
  if (duplicateIds.length > 0) return { status: 'stopped', duplicateIds };

  const planByCode = new Map(plan.map((part) => [part.code, part]));
  const foundByCode = new Map(findings.parts.map((part) => [part.crafterId, part]));

  const unchanged: UnchangedPart[] = [];
  const shapeChanged: ShapeChangedPart[] = [];
  const moved: MovedPart[] = [];
  const toAdopt: PartToAdopt[] = [];

  for (const found of [...findings.parts].sort((a, b) => compareCodes(a.crafterId, b.crafterId))) {
    const known = planByCode.get(found.crafterId);
    if (known === undefined) {
      toAdopt.push({
        ...finding(found.crafterId, found),
        hasValidCode: isPartCode(found.crafterId),
        hints: { ...found.hints },
        problems: [...found.problems],
        finishedSize: found.finishedSize,
      });
      continue;
    }
    const stored = known.stored;
    if ((stored?.shapeFingerprint ?? null) !== found.shapeFingerprint) {
      shapeChanged.push({
        ...finding(known.code, found),
        before: stored?.finishedSize ?? null,
        after: found.finishedSize,
        volumeBeforeMm3: stored?.volumeMm3 ?? null,
        volumeAfterMm3: found.volumeMm3,
        centreShift: shiftBetween(stored?.centreMm ?? null, found.centreMm),
      });
    } else if ((stored?.placementFingerprint ?? null) !== found.placementFingerprint) {
      moved.push({
        ...finding(known.code, found),
        shift: shiftBetween(stored?.centreMm ?? null, found.centreMm),
        finishedSize: found.finishedSize,
      });
    } else {
      unchanged.push({ ...finding(known.code, found), finishedSize: found.finishedSize });
    }
  }

  const missingParts = plan
    .filter((part) => !foundByCode.has(part.code))
    .sort((a, b) => compareCodes(a.code, b.code));
  const solids = [...findings.unlinkedSolids].sort((a, b) => byText(a.objectName, b.objectName));

  const unlinked: UnlinkedSolidFinding[] = solids.map((solid) => ({
    objectName: solid.objectName,
    label: solid.label,
    typeId: solid.typeId,
    shapeFingerprint: solid.shapeFingerprint,
    finishedSize: solid.finishedSize,
    suggestedPartCodes: missingParts
      .filter((part) => part.stored?.shapeFingerprint === solid.shapeFingerprint)
      .map((part) => part.code),
    sameShapeAs: solids
      .filter((other) => other !== solid && other.shapeFingerprint === solid.shapeFingerprint)
      .map((other) => other.objectName),
  }));

  const missing: MissingPart[] = missingParts.map((part) => ({
    code: part.code,
    lastObjectName: part.stored?.objectName ?? null,
    lastLabel: part.stored?.label ?? null,
    lastFinishedSize: part.stored?.finishedSize ?? null,
    suggestedSolids: solids
      .filter((solid) => part.stored?.shapeFingerprint === solid.shapeFingerprint)
      .map((solid) => solid.objectName),
  }));

  const identicalGroups = identicalGroupsOf(findings.parts, planByCode);

  return {
    status: 'reconciled',
    counts: {
      unchanged: unchanged.length,
      shapeChanged: shapeChanged.length,
      moved: moved.length,
      toAdopt: toAdopt.length,
      unlinked: unlinked.length,
      missing: missing.length,
      identicalGroups: identicalGroups.length,
    },
    unchanged,
    shapeChanged,
    moved,
    toAdopt,
    unlinked,
    missing,
    identicalGroups,
  };
}

/**
 * Parts in the model with equal shape fingerprints and valid part codes, two or more to a
 * group, proposed as identical (guidelines 6.4). A group is confirmed when every member is in the plan and all of
 * them lead to the same part through `sameAsCode`.
 */
function identicalGroupsOf(
  parts: readonly FoundPart[],
  planByCode: ReadonlyMap<string, PlanPart>,
): IdenticalGroup[] {
  const byShape = new Map<string, string[]>();
  for (const part of parts) {
    // An object whose ID is not a part code cannot be a member until its ID is put right.
    if (part.shapeFingerprint === null || !isPartCode(part.crafterId)) continue;
    byShape.set(part.shapeFingerprint, [...(byShape.get(part.shapeFingerprint) ?? []), part.crafterId]);
  }
  return [...byShape]
    .filter(([, codes]) => codes.length >= 2)
    .map(([shapeFingerprint, codes]) => {
      const sorted = [...codes].sort(compareCodes);
      const leaders = new Set(
        sorted.map((code) => {
          const known = planByCode.get(code);
          return known === undefined ? null : (known.sameAsCode ?? known.code);
        }),
      );
      return { shapeFingerprint, codes: sorted, isConfirmed: !leaders.has(null) && leaders.size === 1 };
    })
    .sort((a, b) => compareCodes(a.codes[0] ?? '', b.codes[0] ?? ''));
}
