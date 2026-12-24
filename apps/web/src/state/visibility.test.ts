import { expect, test } from 'vitest';
import {
  canHide,
  hasVisibilityControl,
  hiddenParts,
  hiddenSummary,
  layerAction,
  layerVisibility,
  type VisibilityPart,
} from './visibility.ts';

const part = (code: string, layerCode: string, hasMesh = true): VisibilityPart => ({
  code,
  layerCode,
  hasMesh,
});

// Plain data: no fixture has a part on the safety layer yet.
const parts = [
  part('P-001', 'wood'),
  part('P-002', 'wood'),
  part('P-008', 'electrical'),
  part('P-009', 'electrical'),
  part('P-010', 'electrical', false),
  part('P-030', 'safety'),
  part('P-031', 'safety'),
];

test('a part on the safety layer can never be hidden, and has no control', () => {
  expect(canHide({ layerCode: 'safety' })).toBe(false);
  expect(canHide({ layerCode: 'wood' })).toBe(true);
  expect(hasVisibilityControl(part('P-030', 'safety'))).toBe(false);
  // Even a hidden set that names it hides nothing.
  expect(hiddenParts(parts, new Set(['P-030', 'P-031']))).toEqual([]);
  expect(layerVisibility('safety', parts, new Set(['P-030']))).toEqual({ kind: 'always-shown' });
  expect(layerAction({ kind: 'always-shown' })).toBeNull();
});

test('a part missing from the model has no control and is never counted as hidden', () => {
  expect(hasVisibilityControl(part('P-010', 'electrical', false))).toBe(false);
  expect(hiddenParts(parts, new Set(['P-010']))).toEqual([]);
  expect(layerVisibility('stone', [part('P-040', 'stone', false)], new Set())).toEqual({ kind: 'not-drawn' });
});

test('a layer is shown, mixed or hidden by its drawn parts; a mixed layer’s control shows them all', () => {
  const shown = layerVisibility('electrical', parts, new Set());
  expect(shown).toEqual({ kind: 'shown', drawn: 2, hidden: 0 });
  expect(layerAction(shown)).toBe('hide');
  const mixed = layerVisibility('electrical', parts, new Set(['P-008', 'P-001']));
  expect(mixed).toEqual({ kind: 'mixed', drawn: 2, hidden: 1 });
  expect(layerAction(mixed)).toBe('show');
  const hidden = layerVisibility('electrical', parts, new Set(['P-008', 'P-009', 'P-010']));
  expect(hidden).toEqual({ kind: 'hidden', drawn: 2, hidden: 2 });
  expect(layerAction(hidden)).toBe('show');
});

test('the summary counts the hidden parts and names their layers in the list’s order', () => {
  expect(hiddenSummary(parts, new Set(), ['wood', 'electrical'])).toBeNull();
  expect(hiddenSummary(parts, new Set(['P-030']), ['wood'])).toBeNull();
  expect(hiddenSummary(parts, new Set(['P-009', 'P-001', 'gone']), ['wood', 'electrical', 'safety'])).toEqual(
    {
      hidden: 2,
      drawn: 6,
      layerCodes: ['wood', 'electrical'],
    },
  );
  // A layer the order does not know comes last.
  expect(hiddenSummary([part('P-050', 'finish'), ...parts], new Set(['P-050', 'P-001']), ['wood'])).toEqual({
    hidden: 2,
    drawn: 7,
    layerCodes: ['wood', 'finish'],
  });
});
