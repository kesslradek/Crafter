// How the screens and the printed sheets write figures, codes, times and lists (design system,
// "Voice and wording"): figures with the × sign and the unit, millimetres throughout, codes as the
// plan names them, lists in plain English. The one copy of each helper for the whole client; the
// reconcile screen keeps only what is its own in `screens/reconcile/format.ts`.
import type { CodesLabel } from '@crafter/schema/api';

/** One decimal place, without a trailing ".0" and with no negative zero: 45, 473.4. */
export function formatMm(valueMm: number): string {
  const tenths = Math.round(valueMm * 10);
  const text = (tenths / 10).toFixed(tenths % 10 === 0 ? 0 : 1);
  return text === '-0' ? '0' : text;
}

/** "45 × 60 × 473.4 mm": figures, the × sign, a space and the unit, in the order given. */
export function formatSizesMm(sizesMm: readonly number[]): string {
  return `${sizesMm.map(formatMm).join(' × ')} mm`;
}

/** "45 × 60 × 473.4 mm" from thickness, width and length, in that order. */
export function formatTwlMm(thicknessMm: number, widthMm: number, lengthMm: number): string {
  return formatSizesMm([thicknessMm, widthMm, lengthMm]);
}

/** "473.4 mm". */
export const formatLengthMm = (lengthMm: number): string => `${formatMm(lengthMm)} mm`;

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

/** "16:42", in the browser's time zone. The time itself was made by the server. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "24 December 2026, 16:42", in the browser's time zone. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${months[date.getMonth()] ?? ''} ${date.getFullYear()}, ${formatTime(iso)}`;
}

/** ISO 8601 to the minute, for paper: "2026-12-24 16:42". */
export function formatIsoMinute(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatTime(iso)}`;
}

/**
 * When an import happened, as a sentence names it ("the import of 16:42"): the time alone on the
 * day it happened, the date and time on any later day. `now` is the browser's clock.
 */
export function formatImportTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay ? formatTime(iso) : formatDateTime(iso);
}

/** "the import of 16:42", or "the last import" when no time was recorded (before migration 0005). */
export const theImportOf = (importedAt: string | null, now?: Date): string =>
  importedAt === null ? 'the last import' : `the import of ${formatImportTime(importedAt, now)}`;

/** "a", "a and b", "a, b and c". */
export function formatList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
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

/** Codes as the cut list names them: "P-001", "P-002 to P-006", "P-008, P-010 and P-011". */
export function formatCodesLabel(label: CodesLabel): string {
  switch (label.kind) {
    case 'single':
      return label.code;
    case 'range':
      return `${label.firstCode} to ${label.lastCode}`;
    case 'list':
      return formatList(label.codes);
  }
}

/** "1 part", "28 parts"; the plural is the word and an s unless given. */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Where `attachModel` keeps the design's model, relative to the library: `<folder>/model/model.FCStd`
 * (apps/server/README.md). The copy to open and edit in FreeCAD.
 */
export const modelFilePath = (folderPath: string): string => `${folderPath}/model/model.FCStd`;
