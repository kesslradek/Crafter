// How the screens write figures, times and lists (design system, "Voice and wording"): figures
// with the × sign and the unit, codes as the plan names them, lists in plain English.
import type { CodesLabel } from '@crafter/schema/api';
import { formatMm } from '../viewer/format.ts';

/** "939,753 mm³": a volume to the cubic millimetre, with thousands marked. */
export function formatVolumeMm3(volumeMm3: number): string {
  return `${Math.round(volumeMm3).toLocaleString('en-GB')} mm³`;
}

/** "45 × 60 × 473.4 mm" from thickness, width and length, in that order. */
export function formatTwlMm(thicknessMm: number, widthMm: number, lengthMm: number): string {
  return `${formatMm(thicknessMm)} × ${formatMm(widthMm)} × ${formatMm(lengthMm)} mm`;
}

/** "473.4 mm". */
export const formatLengthMm = (lengthMm: number): string => `${formatMm(lengthMm)} mm`;

/** "24 December 2026, 16:42", in the browser's time zone, from a time the server made. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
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
  return sameDay
    ? date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : formatDateTime(iso);
}

/** "the import of 16:42", or "the last import" when no time was recorded (before migration 0005). */
export const theImportOf = (importedAt: string | null, now?: Date): string =>
  importedAt === null ? 'the last import' : `the import of ${formatImportTime(importedAt, now)}`;

/** "P-003", "P-003 and P-004", "P-003, P-004 and P-005". */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

/** Codes as the cut list names them: one, "P-002 to P-006", or a list. */
export function formatCodesLabel(label: CodesLabel): string {
  switch (label.kind) {
    case 'single':
      return label.code;
    case 'range':
      return `${label.firstCode} to ${label.lastCode}`;
    case 'list':
      return label.codes.join(', ');
  }
}

/** "1 part", "28 parts". */
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * Where `attachModel` keeps the design's model, relative to the library: `<folder>/model/model.FCStd`
 * (apps/server/README.md). The copy to open and edit in FreeCAD.
 */
export const modelFilePath = (folderPath: string): string => `${folderPath}/model/model.FCStd`;
