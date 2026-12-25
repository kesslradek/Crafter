import { describe, expect, test } from 'vitest';
import { codesInOrder, keptOrder, moved } from './order.ts';
import {
  count,
  formatCodes,
  formatDateTime,
  formatIsoMinute,
  formatList,
  formatMm,
  formatSizesMm,
  formatVolumeMm3,
} from '../../app/format.ts';
import { formatParameterChange, formatShift, shiftParts } from './format.ts';

describe('figures', () => {
  test('millimetres to one place, without a trailing zero; sizes with the × sign and the unit', () => {
    expect(formatMm(45)).toBe('45');
    expect(formatMm(473.427)).toBe('473.4');
    expect(formatMm(-0.01)).toBe('0');
    expect(formatSizesMm([45, 60, 473.427])).toBe('45 × 60 × 473.4 mm');
    expect(formatVolumeMm3(1050109.4)).toBe('1,050,109 mm³');
  });

  test('a shift names its distance and, in model axes with Z up, its way', () => {
    expect(formatShift({ distanceMm: 5, direction: [0, 0, 1] })).toBe('5.0 mm up');
    expect(formatShift({ distanceMm: 50, direction: [0, -1, 0] })).toBe('50.0 mm along −Y');
    expect(formatShift({ distanceMm: 50.15, direction: [0.6, 0, 0.8] })).toBe('50.1 mm, mostly up');
    expect(formatShift({ distanceMm: 0, direction: null })).toBe('Turned in place');
    expect(formatShift(null)).toBe('Not known');
  });

  test('a shift as its figure and its words, for the screen to style apart', () => {
    expect(shiftParts({ distanceMm: 50, direction: [0.8, 0.6, 0] })).toEqual({
      figure: '50.0 mm',
      words: 'mostly along +X',
    });
    expect(shiftParts({ distanceMm: 5, direction: [0, 0, 1] })).toEqual({ figure: '5.0 mm', words: 'up' });
    expect(shiftParts({ distanceMm: 0, direction: null })).toEqual({
      figure: null,
      words: 'Turned in place',
    });
  });

  test('a parameter change, as the head shows it', () => {
    const mm = (value: number) => ({ value, unit: 'mm' as const });
    expect(formatParameterChange({ name: 'sec_h', before: mm(45), after: mm(50) })).toBe('sec_h 45 → 50 mm');
    expect(formatParameterChange({ name: 'n', before: null, after: { value: 5, unit: null } })).toBe(
      'n added, 5',
    );
    expect(formatParameterChange({ name: 'a', before: { value: 30, unit: 'deg' }, after: null })).toBe(
      'a removed',
    );
  });
});

describe('codes and lists', () => {
  test('three or more consecutive codes are a range; others a list', () => {
    expect(formatCodes(['P-029'])).toBe('P-029');
    expect(formatCodes(['P-029', 'P-030'])).toBe('P-029 and P-030');
    expect(formatCodes(['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006'])).toBe('P-001 to P-006');
    expect(formatCodes(['P-001', 'P-003', 'P-007'])).toBe('P-001, P-003 and P-007');
    expect(formatList([])).toBe('');
    expect(count(1, 'part')).toBe('1 part');
    expect(count(2, 'object was', 'objects were')).toBe('2 objects were');
  });
});

describe('times, made by the server, written in the browser time zone', () => {
  test('on screen and on paper', () => {
    const iso = new Date(2026, 11, 24, 16, 42).toISOString();
    expect(formatDateTime(iso)).toBe('24 December 2026, 16:42');
    expect(formatIsoMinute(iso)).toBe('2026-12-24 16:42');
  });
});

describe('the order of the solids before they are confirmed (D10)', () => {
  const listed = ['Globe', 'Plank1', 'Plank2', 'StoneBase'];

  test('a row moves one place; at either end nothing moves', () => {
    expect(moved(listed, 'StoneBase', -1)).toEqual(['Globe', 'Plank1', 'StoneBase', 'Plank2']);
    expect(moved(listed, 'Globe', -1)).toEqual(listed);
    expect(moved(listed, 'StoneBase', 1)).toEqual(listed);
    expect(moved(listed, 'Nothing', 1)).toEqual(listed);
  });

  test('a read again keeps the order of the solids still listed, and adds new ones at the end', () => {
    expect(keptOrder(['StoneBase', 'Globe', 'Plank1'], ['Globe', 'Plank1', 'Box'])).toEqual([
      'Globe',
      'Plank1',
      'Box',
    ]);
    expect(keptOrder(['Plank1', 'Globe'], ['Globe', 'Plank1'])).toEqual(['Plank1', 'Globe']);
  });

  test('the next codes go to the ticked rows in list order', () => {
    const next = ['P-029', 'P-030', 'P-031', 'P-032'];
    const codes = codesInOrder(
      ['StoneBase', 'Globe', 'Plank1', 'Plank2'],
      new Set(['Plank1', 'StoneBase']),
      next,
    );
    expect([...codes]).toEqual([
      ['StoneBase', 'P-029'],
      ['Plank1', 'P-030'],
    ]);
  });
});
