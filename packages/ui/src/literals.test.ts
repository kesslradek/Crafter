import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, test } from 'vitest';
import { repoRoot } from '../scripts/generate.ts';
import { findLiterals, isScanned, scannedRoots } from '../scripts/literals.ts';

const kinds = (source: string) => findLiterals(source).map((l) => `${l.kind} ${l.text}`);

describe('the literal-value checker', () => {
  test('flags a planted #fff and a planted 12px', () => {
    expect(kinds('.x { color: #fff; }')).toEqual(['hex #fff']);
    expect(kinds('.x { gap: 12px; }')).toEqual(['px 12px']);
    expect(kinds("const style = { margin: '12px' };")).toEqual(['px 12px']);
    expect(kinds('.x { margin: -12px; }')).toEqual(['px 12px']);
  });

  test('flags every hex length, fractional and zero pixels, and colour functions', () => {
    expect(kinds('#abcd #a1b2c3 #a1b2c3d4 0.5px .5px 0px rgb(0 0 0) hsla(0, 0%, 0%, 1)')).toEqual([
      'hex #abcd',
      'hex #a1b2c3',
      'hex #a1b2c3d4',
      'px 0.5px',
      'px .5px',
      'px 0px',
      'colour function rgb(',
      'colour function hsla(',
    ]);
    expect(kinds('<path fill="#4A3626" />')).toEqual(['hex #4A3626']);
  });

  test('does not flag part IDs, fragment references, entities, tokens or words', () => {
    expect(kinds('P-001 P-03 · rev C')).toEqual([]);
    expect(kinds('<a id="#add" href="#abc">')).toEqual([]);
    expect(kinds("<a href={'#bad'}>")).toEqual([]);
    expect(kinds('&#123; /dev/ui#add #12345 #abcde #ghi')).toEqual([]);
    expect(
      kinds(
        'gap: var(--space-4); width: calc(var(--icon-md) * 2); color-mix(in srgb, var(--ink) 86%, var(--surface))',
      ),
    ).toEqual([]);
    expect(kinds('const px = 4; pxToMm(); 12pxx')).toEqual([]);
  });

  test('reports the line and column', () => {
    expect(findLiterals('a\n  b: 3px;')).toEqual([{ line: 2, column: 6, text: '3px', kind: 'px' }]);
  });

  test('scans component and stylesheet sources only, never the snapshot, tests or the grain swatches', () => {
    expect(isScanned('packages/ui/src/Button.tsx')).toBe(true);
    expect(isScanned('apps/web/src/dev/ui-page.css')).toBe(true);
    expect(isScanned('packages/ui/src/generated/icons.tsx')).toBe(true);
    expect(isScanned('packages/ui/design-system/components/bundle.css')).toBe(false);
    expect(isScanned('packages/ui/design-system/tokens.css')).toBe(false);
    expect(isScanned('packages/ui/src/generated/grains.tsx')).toBe(false);
    expect(isScanned('packages/ui/src/literals.test.ts')).toBe(false);
    expect(isScanned('packages/ui/scripts/icons.ts')).toBe(false);
    expect(isScanned('apps/web/index.html')).toBe(false);
  });
});

/** Every file under a folder, as paths relative to the repository root with `/`. */
function filesUnder(dir: string): string[] {
  return readdirSync(join(repoRoot, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(repoRoot, join(entry.parentPath, entry.name)).split(sep).join('/'));
}

test('no component or stylesheet outside the snapshot has a literal colour or pixel size (guidelines 10.3)', () => {
  const scanned = scannedRoots.flatMap(filesUnder).filter(isScanned);
  expect(scanned.length).toBeGreaterThan(0);
  const findings = scanned.flatMap((path) =>
    findLiterals(readFileSync(join(repoRoot, path), 'utf8')).map(
      (l) => `${path}:${l.line}:${l.column} ${l.kind} ${l.text}`,
    ),
  );
  expect(findings).toEqual([]);
});
