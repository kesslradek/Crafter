import { describe, expect, test } from 'vitest';
import {
  count,
  formatCodesLabel,
  formatDateTime,
  formatImportTime,
  formatList,
  formatMm,
  formatSizesMm,
  theImportOf,
} from './format.ts';

// Built from local parts, so the test holds in any time zone.
const at = new Date(2026, 11, 24, 16, 42).toISOString();

describe('import times', () => {
  test('the date and time, in the browser’s zone', () => {
    expect(formatDateTime(at)).toBe('24 December 2026, 16:42');
  });

  test('the time alone on the day of the import, the date too on a later day', () => {
    expect(formatImportTime(at, new Date(2026, 11, 24, 23, 59))).toBe('16:42');
    expect(formatImportTime(at, new Date(2026, 11, 25, 0, 1))).toBe('24 December 2026, 16:42');
  });

  test('as a sentence names it, and when no time was recorded', () => {
    expect(theImportOf(at, new Date(2026, 11, 24, 18, 0))).toBe('the import of 16:42');
    expect(theImportOf(null)).toBe('the last import');
  });
});

// Moved here with the helpers from viewer/format.test.ts: one copy of each helper, one test.
describe('dimensions as the design system writes them', () => {
  test('figures, the × sign, a space and the unit', () => {
    expect(formatSizesMm([45, 60, 473.427221])).toBe('45 × 60 × 473.4 mm');
    expect(formatSizesMm([1.5, 13, 340.059309])).toBe('1.5 × 13 × 340.1 mm');
  });

  test('one decimal place, no trailing zero, no negative zero', () => {
    expect(formatMm(45.000001)).toBe('45');
    expect(formatMm(230.940108)).toBe('230.9');
    expect(formatMm(0.04)).toBe('0');
    expect(formatMm(-0.04)).toBe('0');
    expect(formatMm(9.96)).toBe('10');
  });
});

describe('lists, codes and counts, one way everywhere', () => {
  test('a list in plain English; a cut list’s codes as one, a range or a list', () => {
    expect(formatList([])).toBe('');
    expect(formatList(['P-003'])).toBe('P-003');
    expect(formatList(['P-003', 'P-004', 'P-007'])).toBe('P-003, P-004 and P-007');
    expect(formatCodesLabel({ kind: 'single', code: 'P-001' })).toBe('P-001');
    expect(formatCodesLabel({ kind: 'range', firstCode: 'P-002', lastCode: 'P-006' })).toBe('P-002 to P-006');
    expect(formatCodesLabel({ kind: 'list', codes: ['P-008', 'P-010', 'P-011'] })).toBe(
      'P-008, P-010 and P-011',
    );
  });

  test('a count with its word, the plural given or made', () => {
    expect(count(1, 'part')).toBe('1 part');
    expect(count(28, 'part')).toBe('28 parts');
    expect(count(2, 'object was', 'objects were')).toBe('2 objects were');
  });

  test('a time that is not one is shown as it came', () => {
    expect(formatDateTime('not a time')).toBe('not a time');
  });
});
