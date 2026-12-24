import { expect, test } from 'vitest';
import { useSelection } from './selection.ts';

test('one selection, set and cleared through the store', () => {
  expect(useSelection.getState().selectedId).toBeNull();
  useSelection.getState().select('P-007');
  expect(useSelection.getState().selectedId).toBe('P-007');
  useSelection.getState().select(null);
  expect(useSelection.getState().selectedId).toBeNull();
});
