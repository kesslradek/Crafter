import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { expectedFiles, readText, snapshotDir, snapshotTokens } from '../scripts/generate.ts';
import { readTokens, tokensCss } from '../scripts/tokens.ts';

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

  test('every type style in tokens.json has a custom property', () => {
    const typeCss = readText(join(snapshotDir, '..', 'src', 'generated', 'type.css'));
    for (const group of snapshotTokens().typeGroups) {
      for (const style of group.styles) expect(typeCss).toContain(`--type-${style.name}: `);
    }
  });
});
