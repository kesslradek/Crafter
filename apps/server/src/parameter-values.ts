/** A `parameter` row's value with its unit: the unit is the column that is set (schema README). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ParameterValue } from '@crafter/schema/api';
import { z } from 'zod';

export interface ParameterRow {
  readonly name: string;
  readonly valueMm: number | null;
  readonly valueDeg: number | null;
  readonly valueNumber: number | null;
  readonly comment: string | null;
}

export function parameterValueOf(row: Omit<ParameterRow, 'name' | 'comment'>): ParameterValue {
  if (row.valueMm !== null) return { value: row.valueMm, unit: 'mm' };
  if (row.valueDeg !== null) return { value: row.valueDeg, unit: 'deg' };
  // The CHECK sets exactly one of the three, so this is the plain number.
  return { value: row.valueNumber ?? Number.NaN, unit: null };
}

/**
 * The parameters of the last import of the model a new file replaced, kept by `attachModel` in
 * `derived/` so that the first import of the new file can say which parameters changed (roadmap
 * V1). Attaching deletes the old parameter rows, which the composite foreign key ties to the old
 * hash, and the old `derived/`. It is a cache with the hashes of its inputs: the model it was read
 * from and the file attached after it. Read only by the first import recorded while the revision
 * still holds that attached file (saved again in FreeCAD meanwhile or not); removed when an import
 * is recorded. Deleting it loses only that one report.
 */
export const previousParametersFileName = 'parameters-before-attach.json';

const parameterRowSchema = z.object({
  name: z.string(),
  valueMm: z.number().nullable(),
  valueDeg: z.number().nullable(),
  valueNumber: z.number().nullable(),
  comment: z.string().nullable(),
});

export const previousParametersSchema = z.object({
  /** The model the parameters were imported from. */
  importedSha256: z.string(),
  /** The file attached after it; only an import of this file compares with them. */
  attachedSha256: z.string(),
  parameters: z.array(parameterRowSchema),
});
export type PreviousParameters = z.infer<typeof previousParametersSchema>;

/** The kept parameters in `derivedFolder`, or null when there are none or they do not parse. */
export function readPreviousParameters(derivedFolder: string): PreviousParameters | null {
  try {
    const parsed = previousParametersSchema.safeParse(
      JSON.parse(readFileSync(path.join(derivedFolder, previousParametersFileName), 'utf8')),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
