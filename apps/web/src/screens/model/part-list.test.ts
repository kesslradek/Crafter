import { expect, test } from 'vitest';
import { groupByLayer, type ListedPart } from './part-list.ts';

const part = (code: string, layerCode: string, label: string): ListedPart => ({
  code,
  objectName: label.replace(/ /g, ''),
  label,
  layerCode,
  kind: 'made',
  material: null,
  modelState: 'unchanged',
  sameAsCode: null,
  hasMesh: true,
  missing: [],
  isComplete: true,
});

const parts = [
  part('P-022', 'base', 'Suspension cable 1'),
  part('P-008', 'electrical', 'LED profile 1'),
  part('P-002', 'wood', 'Ring segment 2'),
  part('P-001', 'wood', 'Ring segment 1'),
  part('P-028', 'electrical', 'Feed cable'),
];

test('groups by layer in the order of each group’s first code, parts by code', () => {
  const groups = groupByLayer(parts, '');
  expect(groups.map((g) => g.layerCode)).toEqual(['wood', 'electrical', 'base']);
  expect(groups[0]?.parts.map((p) => p.code)).toEqual(['P-001', 'P-002']);
  expect(groups[1]?.parts.map((p) => p.code)).toEqual(['P-008', 'P-028']);
});

test('the finder matches a code or a name, case ignored, and drops empty groups', () => {
  expect(groupByLayer(parts, 'cable').map((g) => g.parts.map((p) => p.code))).toEqual([['P-022'], ['P-028']]);
  expect(groupByLayer(parts, 'p-00').flatMap((g) => g.parts.map((p) => p.code))).toEqual([
    'P-001',
    'P-002',
    'P-008',
  ]);
  expect(groupByLayer(parts, 'oak')).toEqual([]);
});
