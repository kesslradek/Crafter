// The client's copy of the six fixed layers against the seeded ones (FR-37).
import { fixedLayers } from '@crafter/schema';
import { describe, expect, test } from 'vitest';
import { defaultLayerCode, layerChoices, layerOf } from './labels.ts';

describe('the six layers', () => {
  test('the same codes, names and order as the seed', () => {
    expect(layerChoices.map((l) => [l.code, l.name])).toEqual(
      [...fixedLayers].sort((a, b) => a.sortOrder - b.sortOrder).map((l) => [l.code, l.name]),
    );
  });

  test('each drawn as the design system draws its layer; an unknown code has none', () => {
    for (const choice of layerChoices) expect(layerOf(choice.code)?.layer).toBe(choice.code);
    expect(layerOf('glass')).toBeUndefined();
    expect(defaultLayerCode).toBe('wood');
  });
});
