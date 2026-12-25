import { beforeEach, expect, test } from 'vitest';
import { useSelection } from './selection.ts';
import { hiddenParts, hideableCodes, layerAction, layerVisibility } from './visibility.ts';

const store = () => useSelection.getState();
const hiddenIn = (design: string) => store().hiddenByDesign[design] ?? [];

beforeEach(() => {
  useSelection.setState({ designCode: null, selectedId: null, matchIds: [], hiddenByDesign: {} });
});

test('one selection, set and cleared through the store', () => {
  expect(store().selectedId).toBeNull();
  store().select('P-007');
  expect(store().selectedId).toBe('P-007');
  store().select(null);
  expect(store().selectedId).toBeNull();
});

test('the parts shown as the same shape end with the selection they belong to', () => {
  store().select('P-002');
  store().showMatches(['P-002', 'P-003', 'P-004']);
  expect(store().matchIds).toEqual(['P-003', 'P-004']);
  // Selecting the same part again keeps them; another part, or none, ends them.
  store().select('P-002');
  expect(store().matchIds).toEqual(['P-003', 'P-004']);
  store().select('P-005');
  expect(store().matchIds).toEqual([]);
  store().showMatches(['P-002']);
  store().select(null);
  expect(store()).toMatchObject({ selectedId: null, matchIds: [] });
});

const wood = (code: string) => ({ code, layerCode: 'wood' });
const electrical = (code: string) => ({ code, layerCode: 'electrical' });

test('parts are hidden and shown, one or a layer at once, per design', () => {
  store().hide('HX-001', [wood('P-002')]);
  expect(hiddenIn('HX-001')).toEqual(['P-002']);
  store().hide('HX-001', [electrical('P-008'), electrical('P-009'), wood('P-002')]);
  expect(hiddenIn('HX-001')).toEqual(['P-002', 'P-008', 'P-009']);
  // Another design's parts of the same codes are its own.
  expect(hiddenIn('PW-001')).toEqual([]);
  store().hide('PW-001', [wood('P-008')]);
  store().show('HX-001', ['P-008', 'P-009']);
  expect(hiddenIn('HX-001')).toEqual(['P-002']);
  expect(hiddenIn('PW-001')).toEqual(['P-008']);
  store().showAll('HX-001');
  expect(hiddenIn('HX-001')).toEqual([]);
  expect(store().hiddenByDesign).toEqual({ 'PW-001': ['P-008'] });
});

test('a part on the safety layer is refused', () => {
  store().hide('HX-001', [{ code: 'P-030', layerCode: 'safety' }, wood('P-001')]);
  expect(hiddenIn('HX-001')).toEqual(['P-001']);
  const before = store();
  store().hide('HX-001', [{ code: 'P-030', layerCode: 'safety' }]);
  expect(store()).toBe(before);
});

test('after an import, the parts no longer drawn leave the hidden set; a new part is shown', () => {
  store().hide('HX-001', [wood('P-001'), wood('P-002'), electrical('P-008')]);
  store().keepHidden('HX-001', ['P-001', 'P-008', 'P-029']);
  expect(hiddenIn('HX-001')).toEqual(['P-001', 'P-008']);
  store().keepHidden('HX-001', []);
  expect(store().hiddenByDesign).toEqual({});
});

test('hiding the selected part ends the selection; hiding another keeps it', () => {
  store().enterDesign('HX-001');
  store().select('P-002');
  store().showMatches(['P-002', 'P-003']);
  store().hide('HX-001', [wood('P-005')]);
  expect(store()).toMatchObject({ selectedId: 'P-002', matchIds: ['P-003'] });
  store().hide('HX-001', [wood('P-001'), wood('P-002')]);
  expect(store()).toMatchObject({ selectedId: null, matchIds: [] });
  // A part of the same code hidden in another design is not the selection.
  store().select('P-003');
  store().hide('PW-001', [wood('P-003')]);
  expect(store().selectedId).toBe('P-003');
});

test('selecting a hidden part shows it again, in the design whose page is open', () => {
  store().enterDesign('HX-001');
  store().hide('HX-001', [wood('P-002'), wood('P-003')]);
  store().hide('PW-001', [wood('P-002')]);
  store().select('P-002');
  expect(store().selectedId).toBe('P-002');
  expect(hiddenIn('HX-001')).toEqual(['P-003']);
  expect(hiddenIn('PW-001')).toEqual(['P-002']);
  // The same part selected again, as an address read twice does, changes nothing.
  const before = store();
  store().select('P-002');
  expect(store()).toBe(before);
});

test('a part moved to another layer keeps its own state; into a wholly hidden layer, that layer is mixed', () => {
  // The electrical layer wholly hidden; P-002, selected, so shown, moves onto it.
  store().enterDesign('HX-001');
  store().hide('HX-001', [electrical('P-008'), electrical('P-009')]);
  store().select('P-002');
  const moved = [
    { code: 'P-001', layerCode: 'wood', hasMesh: true },
    { code: 'P-002', layerCode: 'electrical', hasMesh: true },
    { code: 'P-008', layerCode: 'electrical', hasMesh: true },
    { code: 'P-009', layerCode: 'electrical', hasMesh: true },
  ];
  store().keepHidden('HX-001', hideableCodes(moved));
  const hidden = new Set(hiddenIn('HX-001'));
  expect(hiddenParts(moved, hidden).map((p) => p.code)).toEqual(['P-008', 'P-009']);
  expect(store().selectedId).toBe('P-002');
  const state = layerVisibility('electrical', moved, hidden);
  expect(state).toEqual({ kind: 'mixed', drawn: 3, hidden: 2 });
  // One press of the head shows the whole layer, as for any mixed layer.
  expect(layerAction(state)).toBe('show');
  // A hidden part moved with its group to another ordinary layer stays hidden.
  const again = moved.map((p) => (p.code === 'P-008' ? { ...p, layerCode: 'base' } : p));
  store().keepHidden('HX-001', hideableCodes(again));
  expect(hiddenParts(again, new Set(hiddenIn('HX-001'))).map((p) => p.code)).toEqual(['P-008', 'P-009']);
});

test('a hidden part moved onto the safety layer is shown, and stays shown when moved off again', () => {
  store().hide('HX-001', [wood('P-001'), wood('P-002')]);
  const onSafety = [
    { code: 'P-001', layerCode: 'safety', hasMesh: true },
    { code: 'P-002', layerCode: 'wood', hasMesh: true },
  ];
  store().keepHidden('HX-001', hideableCodes(onSafety));
  expect(hiddenIn('HX-001')).toEqual(['P-002']);
  expect(hiddenParts(onSafety, new Set(hiddenIn('HX-001'))).map((p) => p.code)).toEqual(['P-002']);
  const offAgain = onSafety.map((p) => (p.code === 'P-001' ? { ...p, layerCode: 'wood' } : p));
  store().keepHidden('HX-001', hideableCodes(offAgain));
  expect(hiddenParts(offAgain, new Set(hiddenIn('HX-001'))).map((p) => p.code)).toEqual(['P-002']);
});
