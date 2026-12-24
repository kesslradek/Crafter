import { describe, expect, test } from 'vitest';
import { draftSentence, paginate, type SheetLayout } from './paginate.ts';

const rowsOf = (sheet: SheetLayout | undefined) => sheet?.blocks.map((b) => [b.group, b.rows, b.continued]);

describe('paginate', () => {
  test('everything on one sheet: one header, the groups in order, the closing line at the end', () => {
    const sheets = paginate({
      bodyPx: 500,
      headerPx: 20,
      groups: [
        { captionPx: 30, rowsPx: [60, 60] },
        { captionPx: 30, rowsPx: [60] },
      ],
      closingPx: 40,
    });
    expect(sheets).toHaveLength(1);
    expect(rowsOf(sheets[0])).toEqual([
      [0, [0, 1], false],
      [1, [0], false],
    ]);
    expect(sheets[0]?.closing).toBe(true);
  });

  test('a row that does not fit goes whole to the next sheet, under the caption again, marked as continued', () => {
    // 20 header + 30 caption + 3 × 100 = 350; the fourth row (450) would pass 400.
    const sheets = paginate({
      bodyPx: 400,
      headerPx: 20,
      groups: [{ captionPx: 30, rowsPx: [100, 100, 100, 100, 100] }],
      closingPx: 10,
    });
    expect(sheets.map(rowsOf)).toEqual([[[0, [0, 1, 2], false]], [[0, [3, 4], true]]]);
    expect(sheets.map((s) => s.closing)).toEqual([false, true]);
  });

  test('a caption is never left at the foot of a sheet without its first row', () => {
    // After the first group 20 + 30 + 300 = 350; the next caption and row (30 + 40) would pass 400.
    const sheets = paginate({
      bodyPx: 400,
      headerPx: 20,
      groups: [
        { captionPx: 30, rowsPx: [300] },
        { captionPx: 30, rowsPx: [40] },
      ],
      closingPx: 0,
    });
    expect(sheets.map(rowsOf)).toEqual([[[0, [0], false]], [[1, [0], false]]]);
  });

  test('the closing line takes a sheet of its own only when the last one is full', () => {
    const full = paginate({
      bodyPx: 100,
      headerPx: 10,
      groups: [{ captionPx: 10, rowsPx: [70] }],
      closingPx: 20,
    });
    expect(full.map((s) => [s.blocks.length, s.closing])).toEqual([
      [1, false],
      [0, true],
    ]);
    const room = paginate({
      bodyPx: 100,
      headerPx: 10,
      groups: [{ captionPx: 10, rowsPx: [60] }],
      closingPx: 20,
    });
    expect(room.map((s) => [s.blocks.length, s.closing])).toEqual([[1, true]]);
  });

  test('a row taller than a sheet is placed on a sheet of its own, never dropped or split', () => {
    const sheets = paginate({
      bodyPx: 100,
      headerPx: 10,
      groups: [{ captionPx: 10, rowsPx: [50, 500, 50] }],
      closingPx: 0,
    });
    expect(sheets.map(rowsOf)).toEqual([[[0, [0], false]], [[0, [1], true]], [[0, [2], true]]]);
  });

  test('every row is placed exactly once, in order', () => {
    const groups = [5, 1, 3, 1, 1, 1, 1].map((n, g) => ({
      captionPx: 28,
      rowsPx: Array.from({ length: n }, (_, r) => 50 + ((g + r) % 3) * 20),
    }));
    const sheets = paginate({ bodyPx: 420, headerPx: 24, groups, closingPx: 44 });
    const placed = sheets.flatMap((s) => s.blocks.flatMap((b) => b.rows.map((r) => `${b.group}:${r}`)));
    expect(placed).toEqual(groups.flatMap((g, i) => g.rowsPx.map((_, r) => `${i}:${r}`)));
    expect(sheets.filter((s) => s.closing)).toHaveLength(1);
    expect(sheets[sheets.length - 1]?.closing).toBe(true);
  });
});

describe('the draft mark', () => {
  test('a complete list says the revision is not released', () => {
    expect(draftSentence('R01', [0, 0], 0)).toBe(
      'R01 is not released: its sizes may still change. Before you cut, check that this is the latest print.',
    );
  });

  test('an incomplete list says how many rows are crossed out, on which sheets (D18)', () => {
    expect(draftSentence('R01', [1, 3], 1)).toBe(
      'Incomplete: 4 rows are crossed out, 1 on sheet 1 and 3 on this sheet. Do not cut them from this print.',
    );
    expect(draftSentence('R01', [0, 2], 0)).toBe(
      'Incomplete: 2 rows are crossed out, 2 on sheet 2. Do not cut them from this print.',
    );
    expect(draftSentence('R01', [1], 0)).toBe(
      'Incomplete: 1 row is crossed out, all on this sheet. Do not cut it from this print.',
    );
  });
});
