// What only the reconcile screen writes: a finished size or its absence, how far a part moved,
// a parameter change (design system README, "Voice and wording"). The figures, codes, times and
// lists every screen shares are in `app/format.ts`. Pure functions, tested in format.test.ts.
import type { FinishedSize, ParameterChange, Shift } from '@crafter/schema/api';
import { formatMm, formatSizesMm } from '../../app/format.ts';

/** A finished size, smallest to largest as the bridge sorts it; "No size" without one. */
export function formatFinishedSize(size: FinishedSize | null): string {
  return size === null ? 'No size' : formatSizesMm(size.sizesMm);
}

/**
 * How far and which way a centre moved, in model axes (Z up), as its figure and its words:
 * `{ figure: '50.2 mm', words: 'mostly along +Y' }`. The figure is null when not known or when
 * the part turned in place; the words are null when there is no direction to give.
 */
export function shiftParts(shift: Shift | null): { figure: string | null; words: string | null } {
  if (shift === null) return { figure: null, words: 'Not known' };
  const figure = `${shift.distanceMm.toFixed(1)} mm`;
  if (shift.direction === null) return { figure: null, words: 'Turned in place' };
  const [x, y, z] = shift.direction;
  const axes = [
    { size: Math.abs(z), words: z > 0 ? 'up' : 'down' },
    { size: Math.abs(x), words: x > 0 ? 'along +X' : 'along −X' },
    { size: Math.abs(y), words: y > 0 ? 'along +Y' : 'along −Y' },
  ].sort((a, b) => b.size - a.size);
  const main = axes[0];
  if (main === undefined) return { figure, words: null };
  return { figure, words: main.size >= 0.99 ? main.words : `mostly ${main.words}` };
}

/** The same in one phrase: "5.0 mm up", "50.2 mm, mostly along +Y". */
export function formatShift(shift: Shift | null): string {
  const { figure, words } = shiftParts(shift);
  if (figure === null) return words ?? '';
  if (words === null) return figure;
  return words.startsWith('mostly') ? `${figure}, ${words}` : `${figure} ${words}`;
}

/** "sec_h 45 → 50 mm", for the head's parameters fact. */
export function formatParameterChange(change: ParameterChange): string {
  const value = (v: ParameterChange['before']) =>
    v === null ? 'none' : v.unit === null ? String(v.value) : formatMm(v.value);
  const unit = change.after?.unit ?? change.before?.unit ?? null;
  const suffix = unit === null ? '' : unit === 'deg' ? '°' : ' mm';
  if (change.before === null) return `${change.name} added, ${value(change.after)}${suffix}`;
  if (change.after === null) return `${change.name} removed`;
  return `${change.name} ${value(change.before)} → ${value(change.after)}${suffix}`;
}
