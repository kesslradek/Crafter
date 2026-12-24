/**
 * A part's stored geometry (`part_geometry`, roadmap V1.2): what the part looked like when the plan
 * last took note of it, the input the next import is compared against (guidelines 7.4). Written
 * when a part enters the plan (adopted, confirmed), when a command stamps it (reassigned), and by
 * `importModel` under D11 (`rollStoredGeometryForward`).
 */
import type { Geometry } from '@crafter/bridge';
import { and, eq, part, partGeometry, planObject, type CrafterWriter } from '@crafter/schema';

export type GeometryPart = Geometry['parts'][number];

/** The `part_geometry` row for a part as the import found it: what it looks like now, accepted. */
export function partGeometryValues(
  partId: string,
  found: GeometryPart,
  now: Date,
): typeof partGeometry.$inferInsert {
  const measures = found.measures;
  const size = measures?.finishedSize ?? null;
  const centre = measures?.centreMm ?? null;
  return {
    id: partId,
    objectName: found.objectName,
    label: found.label,
    shapeFingerprint: found.shapeFingerprint,
    placementFingerprint: found.placementFingerprint,
    volumeMm3: measures?.volumeMm3 ?? null,
    areaMm2: measures?.areaMm2 ?? null,
    centreXMm: centre?.[0] ?? null,
    centreYMm: centre?.[1] ?? null,
    centreZMm: centre?.[2] ?? null,
    finishedSizeMinMm: size?.sizesMm[0] ?? null,
    finishedSizeMidMm: size?.sizesMm[1] ?? null,
    finishedSizeMaxMm: size?.sizesMm[2] ?? null,
    finishedSizeAxes: size?.axes ?? null,
    recordedAt: now.toISOString(),
  };
}

/** Sets a part's stored geometry, inserting the row when the part has none yet. */
export function storePartGeometry(db: CrafterWriter, values: typeof partGeometry.$inferInsert): void {
  // `set` repeats the id, unchanged, which the immutability trigger allows.
  db.insert(partGeometry).values(values).onConflictDoUpdate({ target: partGeometry.id, set: values }).run();
}

/** The draft's parts by code, with their ids. */
export function partIdsByCode(db: CrafterWriter, revisionId: string): Map<string, string> {
  const rows = db
    .select({ id: planObject.id, code: planObject.code })
    .from(planObject)
    .innerJoin(part, eq(part.id, planObject.id))
    .where(and(eq(planObject.revisionId, revisionId), eq(planObject.objectType, 'part')))
    .all();
  return new Map(rows.map((row) => [row.code, row.id]));
}

/**
 * D11 (roadmap V1): the plan takes note of a part's new geometry at the next import of a changed
 * model. Called by `importModel` when the model's bytes differ from the last import, before
 * `derived/` is replaced: every known part's stored geometry becomes what the previous import
 * found for it. A part the previous import did not find keeps what it had. So a part shows as
 * "shape changed" or "moved" for exactly one import: changed since the owner last imported.
 *
 * To reverse D11, remove the one call in `model-import.ts` (`acceptImport`); nothing else
 * depends on it. Returns how many parts were rolled forward.
 */
export function rollStoredGeometryForward(
  db: CrafterWriter,
  revisionId: string,
  previous: Geometry,
  now: Date,
): number {
  const found = new Map(previous.parts.map((p) => [p.crafterId, p]));
  let count = 0;
  for (const [code, partId] of partIdsByCode(db, revisionId)) {
    const was = found.get(code);
    if (was === undefined) continue;
    storePartGeometry(db, partGeometryValues(partId, was, now));
    count += 1;
  }
  return count;
}
