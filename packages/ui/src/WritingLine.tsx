/** Ruled lines on paper to write a measured size or a note on (`cr-writeline`), `print-line-gap` apart. */
export function WritingLines({ count }: { count: 1 | 2 | 3 }) {
  return Array.from({ length: count }, (_, i) => <span key={i} className="cr-writeline"></span>);
}
