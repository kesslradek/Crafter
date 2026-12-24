// Plan object codes: `P-001` and its siblings (guidelines section 6.3, FR-04,
// FR-58). Assigned in order per design and never reused: the high-water mark is
// kept in `code_counter`, not taken from the rows that exist.
import { and, eq, sql } from 'drizzle-orm';
import {
  codePrefixByObjectType,
  codePrefixes,
  planObjectCodePattern,
  type CodePrefix,
  type PlanObjectType,
} from './closed-sets.ts';
import type { CrafterWriter } from './database.ts';
import { codeCounter } from './tables.ts';
import { ulid } from './ulid.ts';

/**
 * `P` and 1 give `P-001`. At least three digits; past 999 the number widens with
 * no leading zero (`P-1000`), so a code read by a person never changes length
 * for an existing object. Text order breaks at that point: sort with `compareCodes`.
 */
export const formatCode = (prefix: CodePrefix, number: number): string => {
  if (!Number.isSafeInteger(number) || number < 1)
    throw new RangeError(`Code number out of range: ${number}`);
  return `${prefix}-${String(number).padStart(3, '0')}`;
};

export type ParsedCode =
  { ok: true; prefix: CodePrefix; number: number } | { ok: false; reason: 'bad_format' };

export const parseCode = (code: string): ParsedCode => {
  const match = planObjectCodePattern.exec(code);
  const prefix = codePrefixes.find((candidate) => candidate === match?.[1]);
  const digits = match?.[2];
  if (prefix === undefined || digits === undefined) return { ok: false, reason: 'bad_format' };
  return { ok: true, prefix, number: Number(digits) };
};

/** Orders codes by prefix, then by number. Codes that do not parse sort last, as text. */
export const compareCodes = (a: string, b: string): number => {
  const pa = parseCode(a);
  const pb = parseCode(b);
  if (pa.ok && pb.ok) {
    if (pa.prefix !== pb.prefix) return pa.prefix < pb.prefix ? -1 : 1;
    return pa.number - pb.number;
  }
  if (pa.ok) return -1;
  if (pb.ok) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/**
 * Hands out the next code of an object type for a design and records it, in one
 * statement. Call it inside the transaction that creates the object; if that
 * transaction rolls back, the number is not used up.
 */
export const allocateCode = (db: CrafterWriter, designId: string, objectType: PlanObjectType): string => {
  const prefix = codePrefixByObjectType[objectType];
  const row = db
    .insert(codeCounter)
    .values({ id: ulid(), designId, prefix, lastNumber: 1 })
    .onConflictDoUpdate({
      target: [codeCounter.designId, codeCounter.prefix],
      set: { lastNumber: sql`${codeCounter.lastNumber} + 1` },
    })
    .returning({ lastNumber: codeCounter.lastNumber })
    .get();
  return formatCode(prefix, row.lastNumber);
};

/**
 * The next `count` codes `allocateCode` would hand out for an object type, without recording
 * anything: for a command that must name the codes before the transaction that takes them (a
 * stamp writes them into the model first). `floorNumber` is a number already in use outside the
 * counter, such as a code found in a model and not yet recorded: the codes come after it, as they
 * would once `recordExistingCode` had recorded it. The transaction that takes the codes calls
 * `recordExistingCode` for that code and then `allocateCode`, and gets exactly these.
 */
export const peekCodes = (
  db: CrafterWriter,
  designId: string,
  objectType: PlanObjectType,
  count: number,
  floorNumber = 0,
): string[] => {
  const prefix = codePrefixByObjectType[objectType];
  const row = db
    .select({ lastNumber: codeCounter.lastNumber })
    .from(codeCounter)
    .where(and(eq(codeCounter.designId, designId), eq(codeCounter.prefix, prefix)))
    .get();
  const last = Math.max(row?.lastNumber ?? 0, floorNumber);
  return Array.from({ length: count }, (_, i) => formatCode(prefix, last + 1 + i));
};

/**
 * Records a code that already exists, such as a `CrafterId` found in a model on
 * import, so that `allocateCode` never hands it out again. Never lowers the mark.
 */
export const recordExistingCode = (
  db: CrafterWriter,
  designId: string,
  code: string,
): { ok: true } | { ok: false; reason: 'bad_format' } => {
  const parsed = parseCode(code);
  if (!parsed.ok) return parsed;
  db.insert(codeCounter)
    .values({ id: ulid(), designId, prefix: parsed.prefix, lastNumber: parsed.number })
    .onConflictDoUpdate({
      target: [codeCounter.designId, codeCounter.prefix],
      set: { lastNumber: sql`max(${codeCounter.lastNumber}, excluded.last_number)` },
    })
    .run();
  return { ok: true };
};
