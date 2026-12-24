import { expect, test } from 'vitest';
import { hiddenSentence, layerCaption, layerToggleLabel, partToggleLabel } from './visibility-wording.ts';

test('a part’s control says what it will do and names the part', () => {
  const ring = { code: 'P-002', label: 'Ring segment 2' };
  expect(partToggleLabel(ring, false)).toBe('Hide P-002 Ring segment 2');
  expect(partToggleLabel(ring, true)).toBe('Show P-002 Ring segment 2');
  expect(partToggleLabel({ code: 'P-009', label: null }, false)).toBe('Hide P-009');
});

test('a layer’s control and caption follow its state', () => {
  expect(layerToggleLabel('electrical', { kind: 'shown', drawn: 7, hidden: 0 })).toBe(
    'Hide the 7 parts of the electrical layer',
  );
  expect(layerToggleLabel('electrical', { kind: 'mixed', drawn: 7, hidden: 6 })).toBe(
    'Show all 7 parts of the electrical layer',
  );
  expect(layerToggleLabel('base', { kind: 'hidden', drawn: 7, hidden: 7 })).toBe(
    'Show the 7 parts of the shared base layer',
  );
  expect(layerToggleLabel('wood', { kind: 'shown', drawn: 1, hidden: 0 })).toBe(
    'Hide the part of the wood layer',
  );
  expect(layerToggleLabel('safety', { kind: 'always-shown' })).toBeNull();
  expect(layerToggleLabel('wood', { kind: 'not-drawn' })).toBeNull();

  expect(layerCaption({ kind: 'shown', drawn: 7, hidden: 0 })).toBeNull();
  expect(layerCaption({ kind: 'mixed', drawn: 7, hidden: 6 })).toBe('6 of 7 hidden');
  expect(layerCaption({ kind: 'hidden', drawn: 7, hidden: 7 })).toBe('7 of 7 hidden');
  expect(layerCaption({ kind: 'always-shown' })).toBe('The safety layer is always shown.');
});

test('the viewer’s line says how many parts are hidden and from which layers', () => {
  expect(hiddenSentence({ hidden: 1, drawn: 28, layerCodes: ['wood'] })).toBe(
    '1 part is hidden, from the wood layer.',
  );
  expect(hiddenSentence({ hidden: 8, drawn: 28, layerCodes: ['wood', 'electrical'] })).toBe(
    '8 parts are hidden, from the wood and electrical layers.',
  );
  expect(hiddenSentence({ hidden: 28, drawn: 28, layerCodes: ['wood', 'electrical', 'base'] })).toBe(
    'All 28 parts are hidden, from the wood, electrical and shared base layers.',
  );
  expect(hiddenSentence({ hidden: 1, drawn: 1, layerCodes: ['stone'] })).toBe(
    'The one part is hidden, from the stone and metal layer.',
  );
});
