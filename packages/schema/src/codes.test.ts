import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { allocateCode, compareCodes, formatCode, parseCode, peekCodes, recordExistingCode } from './codes.ts';
import { planObject } from './tables.ts';
import { insertDesign, insertPart, insertRevision, tempLibrary, type TempLibrary } from './test-support.ts';

describe('formatCode and parseCode', () => {
  test('three digits, widening past 999 with no leading zero', () => {
    expect(formatCode('P', 1)).toBe('P-001');
    expect(formatCode('PH', 42)).toBe('PH-042');
    expect(formatCode('P', 999)).toBe('P-999');
    expect(formatCode('P', 1000)).toBe('P-1000');
    expect(() => formatCode('P', 0)).toThrow(RangeError);
    expect(() => formatCode('P', 1.5)).toThrow(RangeError);
  });

  test('round-trips', () => {
    for (const number of [1, 9, 10, 99, 100, 999, 1000, 12345]) {
      expect(parseCode(formatCode('N', number))).toEqual({ ok: true, prefix: 'N', number });
    }
    expect(parseCode('PH-007')).toEqual({ ok: true, prefix: 'PH', number: 7 });
  });

  test('refuses what formatCode would never write', () => {
    for (const code of ['P-000', 'P-01', 'P-0001', 'X-001', 'p-001', 'P001', 'P-1e3']) {
      expect(parseCode(code)).toEqual({ ok: false, reason: 'bad_format' });
    }
  });

  test('compareCodes sorts by prefix, then by number, also past 999', () => {
    const codes = ['P-1000', 'P-010', 'J-002', 'P-999', 'P-002', 'PH-001'];
    expect([...codes].sort(compareCodes)).toEqual(['J-002', 'P-002', 'P-010', 'P-999', 'P-1000', 'PH-001']);
  });
});

describe('allocateCode', () => {
  let temp: TempLibrary;
  beforeEach(() => {
    temp = tempLibrary();
  });
  afterEach(() => {
    temp.dispose();
  });

  test('hands out codes in order, per design and per prefix', () => {
    const a = insertDesign(temp.library, 'HX-001');
    const b = insertDesign(temp.library, 'PW-001');
    expect(allocateCode(temp.library.db, a, 'part')).toBe('P-001');
    expect(allocateCode(temp.library.db, a, 'part')).toBe('P-002');
    expect(allocateCode(temp.library.db, a, 'placeholder')).toBe('PH-001');
    expect(allocateCode(temp.library.db, b, 'part')).toBe('P-001');
  });

  test('never reuses a number after the part is deleted', () => {
    const designId = insertDesign(temp.library);
    const revisionId = insertRevision(temp.library, designId);
    insertPart(temp.library, revisionId, allocateCode(temp.library.db, designId, 'part'));
    const last = allocateCode(temp.library.db, designId, 'part');
    const lastId = insertPart(temp.library, revisionId, last);
    expect(last).toBe('P-002');

    temp.library.db.delete(planObject).where(eq(planObject.id, lastId)).run();
    expect(allocateCode(temp.library.db, designId, 'part')).toBe('P-003');
  });

  test('a rolled-back allocation does not use the number up', () => {
    const designId = insertDesign(temp.library);
    expect(() =>
      temp.library.db.transaction((tx) => {
        allocateCode(tx, designId, 'part');
        throw new Error('the command failed');
      }),
    ).toThrow('the command failed');
    expect(allocateCode(temp.library.db, designId, 'part')).toBe('P-001');
  });

  test('a code found in a model raises the mark and never lowers it', () => {
    const designId = insertDesign(temp.library);
    expect(recordExistingCode(temp.library.db, designId, 'P-028')).toEqual({ ok: true });
    expect(recordExistingCode(temp.library.db, designId, 'P-003')).toEqual({ ok: true });
    expect(allocateCode(temp.library.db, designId, 'part')).toBe('P-029');
    expect(recordExistingCode(temp.library.db, designId, 'Segment1')).toEqual({
      ok: false,
      reason: 'bad_format',
    });
  });

  test('widens past 999', () => {
    const designId = insertDesign(temp.library);
    recordExistingCode(temp.library.db, designId, 'P-999');
    expect(allocateCode(temp.library.db, designId, 'part')).toBe('P-1000');
  });

  test('peekCodes names what allocateCode will hand out, and records nothing', () => {
    const designId = insertDesign(temp.library);
    expect(peekCodes(temp.library.db, designId, 'part', 3)).toEqual(['P-001', 'P-002', 'P-003']);
    expect(peekCodes(temp.library.db, designId, 'part', 2)).toEqual(['P-001', 'P-002']);
    allocateCode(temp.library.db, designId, 'part');
    expect(peekCodes(temp.library.db, designId, 'part', 2)).toEqual(['P-002', 'P-003']);
    // A code found in a model and not yet recorded: the peek comes after it, as the allocation will.
    expect(peekCodes(temp.library.db, designId, 'part', 2, 28)).toEqual(['P-029', 'P-030']);
    expect(peekCodes(temp.library.db, designId, 'part', 1, 0)).toEqual(['P-002']);
    recordExistingCode(temp.library.db, designId, 'P-028');
    expect([
      allocateCode(temp.library.db, designId, 'part'),
      allocateCode(temp.library.db, designId, 'part'),
    ]).toEqual(['P-029', 'P-030']);
  });
});
