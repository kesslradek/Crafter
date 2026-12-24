import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  expectedFiles,
  manifestIconOrder,
  readIconOrder,
  readText,
  snapshotDir,
  snapshotProblems,
  snapshotTokens,
} from '../scripts/generate.ts';
import { bundleTypeBlock, readTokens, tokensCss, typeBlock } from '../scripts/tokens.ts';

describe('tokens', () => {
  test("the generator reproduces the snapshot's tokens.css byte for byte", () => {
    expect(tokensCss(snapshotTokens())).toBe(readText(join(snapshotDir, 'tokens.css')));
  });

  const minimal = {
    color: {
      tokens: [
        { name: 'paper', value: '#F2EDE6' },
        { name: 'surface', value: '{paper}' },
      ],
    },
    shadow: { tokens: [] },
    spacing: { tokens: [] },
    radius: { tokens: [] },
    size: { tokens: [] },
    type: { fonts: [], families: { sans: 'x' }, groups: [] },
  };

  test('a token that refers to another becomes var()', () => {
    expect(tokensCss(readTokens(minimal))).toContain('  --surface: var(--paper);\n');
  });

  test('a malformed tokens.json is refused, not half read', () => {
    expect(() => readTokens({ ...minimal, color: { tokens: [{ name: 'paper' }] } })).toThrow(/value/);
    expect(() => readTokens({ ...minimal, type: undefined })).toThrow(/type/);
  });

  test('the generated files are up to date with the snapshot', () => {
    for (const file of expectedFiles()) expect(readText(file.path), file.path).toBe(file.content);
  });

  test("bundle.css's type styles are tokens.json's, byte for byte", () => {
    const block = bundleTypeBlock(readText(join(snapshotDir, 'components', 'bundle.css')));
    expect(block).toBe(typeBlock(snapshotTokens()));
    for (const group of snapshotTokens().typeGroups) {
      for (const style of group.styles) expect(block).toContain(`  --type-${style.name}: `);
    }
  });

  test('bundle.css has a cr-t- class for every type style', () => {
    const css = readText(join(snapshotDir, 'components', 'bundle.css'));
    for (const group of snapshotTokens().typeGroups) {
      for (const { name } of group.styles) {
        expect(css).toContain(
          `.cr-t-${name} { font: var(--type-${name}); letter-spacing: var(--type-${name}-tracking);`,
        );
      }
    }
  });

  test('a changed type style in tokens.json is caught', () => {
    const changed = readTokens({
      ...JSON.parse(readText(join(snapshotDir, 'tokens.json'))),
    });
    const first = changed.typeGroups[0]?.styles[0];
    if (first === undefined) throw new Error('tokens.json has no type style');
    const edited = {
      ...changed,
      typeGroups: [{ ...changed.typeGroups[0]!, styles: [{ ...first, fontWeight: first.fontWeight + 100 }] }],
    };
    expect(typeBlock(edited)).not.toBe(typeBlock(changed));
    expect(bundleTypeBlock('.x { }\n')).toBeUndefined();
  });

  test("order.json is design-system.json's icon order", () => {
    expect(readIconOrder()).toEqual(manifestIconOrder());
  });

  test('the snapshot agrees with itself', () => {
    expect(snapshotProblems()).toEqual([]);
  });
});
