import { describe, expect, test } from 'vitest';
import { formatMm, formatSizeMm } from './format.ts';

describe('dimensions as the design system writes them', () => {
  test('figures, the × sign, a space and the unit', () => {
    expect(formatSizeMm([45, 60, 473.427221])).toBe('45 × 60 × 473.4 mm');
    expect(formatSizeMm([1.5, 13, 340.059309])).toBe('1.5 × 13 × 340.1 mm');
  });

  test('one decimal place, no trailing zero, no negative zero', () => {
    expect(formatMm(45.000001)).toBe('45');
    expect(formatMm(230.940108)).toBe('230.9');
    expect(formatMm(0.04)).toBe('0');
    expect(formatMm(-0.04)).toBe('0');
    expect(formatMm(9.96)).toBe('10');
  });
});
