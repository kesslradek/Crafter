/** A `parameter` row's value with its unit: the unit is the column that is set (schema README). */
import type { ParameterValue } from '@crafter/schema/api';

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
