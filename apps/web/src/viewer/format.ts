/** Millimetres as the design system writes them: figures, the × sign, a space and the unit. */
export function formatSizeMm(sizesMm: readonly number[]): string {
  return `${sizesMm.map(formatMm).join(' × ')} mm`;
}

/** One decimal place, without a trailing ".0": 45, 473.4. */
export function formatMm(valueMm: number): string {
  const tenths = Math.round(valueMm * 10);
  const text = (tenths / 10).toFixed(tenths % 10 === 0 ? 0 : 1);
  return text === '-0' ? '0' : text;
}
