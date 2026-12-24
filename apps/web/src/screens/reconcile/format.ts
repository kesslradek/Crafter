// How figures, codes and times are written on the reconcile and cut-list screens and on paper
// (design system README, "Voice and wording"): figures, the × sign, a space and the unit;
// millimetres throughout. Pure functions, tested in format.test.ts.
import type { FinishedSize, ParameterChange, Shift } from '@crafter/schema/api';

/** One decimal place, without a trailing ".0": 45, 473.4. */
export function formatMm(valueMm: number): string {
  const tenths = Math.round(valueMm * 10);
  const text = (tenths / 10).toFixed(tenths % 10 === 0 ? 0 : 1);
  return text === '-0' ? '0' : text;
}

/** "45 × 60 × 473.4 mm". */
export function formatSizesMm(sizesMm: readonly number[]): string {
  return `${sizesMm.map(formatMm).join(' × ')} mm`;
}

/** A finished size, smallest to largest as the bridge sorts it; "No size" without one. */
export function formatFinishedSize(size: FinishedSize | null): string {
  return size === null ? 'No size' : formatSizesMm(size.sizesMm);
}

/** "1,050,109 mm³": whole cubic millimetres with thousands separated. */
export function formatVolumeMm3(volumeMm3: number): string {
  return `${Math.round(volumeMm3).toLocaleString('en-GB')} mm³`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** "24 December 2026, 16:42", in the browser's time zone. The time itself was made by the server. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()} ${months[date.getMonth()] ?? ''} ${date.getFullYear()}, ${formatTime(iso)}`;
}

/** "16:42". */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** ISO 8601 to the minute, for paper: "2026-12-24 16:42". */
export function formatIsoMinute(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatTime(iso)}`;
}

const partCode = /^P-(\d+)$/;

/**
 * Codes as a person reads them: "P-029", "P-029 and P-030", "P-001 to P-006" for three or more
 * consecutive codes, else "P-001, P-003 and P-007". In the order given.
 */
export function formatCodes(codes: readonly string[]): string {
  const numbers = codes.map((code) => partCode.exec(code)?.[1]);
  const consecutive =
    codes.length >= 3 &&
    numbers.every(
      (n, i) => n !== undefined && (i === 0 || Number(n) === Number(numbers[i - 1] ?? Number.NaN) + 1),
    );
  if (consecutive) return `${codes[0] ?? ''} to ${codes[codes.length - 1] ?? ''}`;
  return formatList(codes);
}

/** "a", "a and b", "a, b and c". */
export function formatList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;
}

/** "1 part", "2 parts". */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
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
