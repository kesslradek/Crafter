// Guidelines 10.3: colours, type, spacing and radius come only from design-system
// tokens. This finds literal colours and pixel sizes in source text. Pure functions;
// the test in src/literals.test.ts walks the folders.

export type Literal = {
  readonly line: number;
  readonly column: number;
  readonly text: string;
  readonly kind: 'hex' | 'px' | 'colour function';
};

/**
 * - hex: `#` and 3, 4, 6 or 8 hex digits, with no word character, `&` or `#` just
 *   before it and no word character or `-` just after it. Skipped when it is the
 *   value of an `id`, `href`, `for`/`htmlFor` or `xlinkHref` attribute (a fragment
 *   reference, not a colour).
 * - px: a number directly followed by `px`, with no word character or `.` before
 *   the number and no word character or `-` after `px`. `0px` and `-12px` count.
 * - colour function: `rgb(`, `rgba(`, `hsl(` or `hsla(` not preceded by a word
 *   character or `-` (so `color-mix(in srgb, …)` is not one).
 */
const patterns: readonly { kind: Literal['kind']; regex: RegExp }[] = [
  { kind: 'hex', regex: /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { kind: 'px', regex: /(?<![\w.])(?:\d+(?:\.\d+)?|\.\d+)px(?![\w-])/g },
  { kind: 'colour function', regex: /(?<![\w-])(?:rgba?|hsla?)\(/g },
];

const referenceAttribute = /(?:\bid|\bhref|\bfor|\bhtmlFor|\bxlinkHref)\s*=\s*\{?\s*["'`]$/;

export function findLiterals(source: string): Literal[] {
  const found: Literal[] = [];
  const lines = source.split('\n');
  lines.forEach((lineText, index) => {
    for (const { kind, regex } of patterns) {
      for (const match of lineText.matchAll(regex)) {
        const column = match.index;
        if (kind === 'hex' && referenceAttribute.test(lineText.slice(0, column))) continue;
        found.push({ line: index + 1, column: column + 1, text: match[0], kind });
      }
    }
  });
  return found.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** The folders scanned, relative to the repository root. */
export const scannedRoots: readonly string[] = ['packages/ui/src', 'apps/web/src'];

/**
 * Files that hold literal values by design, each checked against the snapshot by its own
 * test. The grain swatches are pictures of each wood in its own colours, not interface
 * colours, so they have no tokens; `src/marks.test.tsx` pins every drawing to its file in
 * `assets/Grain/` and to `Crafter.grain()`.
 */
export const exemptFiles: readonly string[] = ['packages/ui/src/generated/grains.tsx'];

/** Whether a file (path relative to the repository root, `/` separated) is scanned. */
export function isScanned(path: string): boolean {
  if (!scannedRoots.some((root) => path.startsWith(`${root}/`))) return false;
  if (exemptFiles.includes(path)) return false;
  if (/\.test\.tsx?$/.test(path)) return false;
  return /\.(?:ts|tsx|css)$/.test(path);
}
