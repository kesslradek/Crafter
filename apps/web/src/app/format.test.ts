import { describe, expect, test } from 'vitest';
import { formatDateTime, formatImportTime, theImportOf } from './format.ts';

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
