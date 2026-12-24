import { expect, test } from 'vitest';
import { useSelection } from './selection.ts';

test('one selection, set and cleared through the store', () => {
  expect(useSelection.getState().selectedId).toBeNull();
  useSelection.getState().select('P-007');
  expect(useSelection.getState().selectedId).toBe('P-007');
  useSelection.getState().select(null);
  expect(useSelection.getState().selectedId).toBeNull();
});

test('the parts shown as the same shape end with the selection they belong to', () => {
  useSelection.getState().select('P-002');
  useSelection.getState().showMatches(['P-002', 'P-003', 'P-004']);
  expect(useSelection.getState().matchIds).toEqual(['P-003', 'P-004']);
  // Selecting the same part again keeps them; another part, or none, ends them.
  useSelection.getState().select('P-002');
  expect(useSelection.getState().matchIds).toEqual(['P-003', 'P-004']);
  useSelection.getState().select('P-005');
  expect(useSelection.getState().matchIds).toEqual([]);
  useSelection.getState().showMatches(['P-002']);
  useSelection.getState().select(null);
  expect(useSelection.getState()).toMatchObject({ selectedId: null, matchIds: [] });
});
