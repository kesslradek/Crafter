// The seed is a copy of the design system's wood table. This test reads the
// design-system file by path (it does not import @crafter/ui) and fails if the
// two differ, so the copy cannot drift.
import { readFileSync } from 'node:fs';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { z } from 'zod';
import { material } from '../tables.ts';
import { tempLibrary, type TempLibrary } from '../test-support.ts';
import { materialSeeds, type MaterialSeed } from './materials.ts';

const woodTypesPath = new URL('../../../ui/design-system/assets/Wood/wood-types.json', import.meta.url);

const woodTypes = z.object({
  units: z.object({
    density: z.string(),
    hardness: z.string(),
    bending: z.string(),
    outdoors: z.string(),
    durability: z.string(),
  }),
  woods: z.array(
    z.strictObject({
      key: z.string(),
      name: z.string(),
      latin: z.string(),
      czech: z.string(),
      group: z.enum(['Common', 'Specific use']),
      density: z.number(),
      hardness: z.number(),
      bending: z.number().int(),
      outdoors: z.number().int(),
      durability: z.string(),
      outnote: z.string(),
      watch: z.string(),
      uses: z.array(z.string()),
    }),
  ),
});

/** The design-system row as the seed should hold it. Units move into names; "" becomes null. */
const expectedSeed = (wood: z.infer<typeof woodTypes>['woods'][number]): MaterialSeed => {
  const range = wood.durability === 'not classified' ? null : wood.durability.split('–').map(Number);
  return {
    code: wood.key,
    name: wood.name,
    latinName: wood.latin,
    czechName: wood.czech,
    isCommon: wood.group === 'Common',
    densityKgM3: wood.density,
    hardnessKn: wood.hardness,
    steamBendingRating: wood.bending,
    outdoorRating: wood.outdoors,
    durabilityClassMin: range === null ? null : (range[0] ?? NaN),
    durabilityClassMax: range === null ? null : (range.at(-1) ?? NaN),
    outdoorNote: wood.outnote === '' ? null : wood.outnote,
    cautionNote: wood.watch === '' ? null : wood.watch,
    typicalUses: wood.uses,
  };
};

const source = woodTypes.parse(JSON.parse(readFileSync(woodTypesPath, 'utf8')));

test('the units the seed column names assume are the ones the design system states', () => {
  expect(source.units.density).toMatch(/^kg\/m3\b/);
  expect(source.units.hardness).toMatch(/^kN, Janka side hardness/);
  expect(source.units.bending).toBe('1 poor to 4 very good, steam bending');
  expect(source.units.outdoors).toBe('1 indoors only to 4 excellent');
  expect(source.units.durability).toMatch(/^EN 350 class .* 1 very durable to 5 not durable$/);
});

test('the seed module equals the 18 woods in wood-types.json', () => {
  expect(source.woods).toHaveLength(18);
  expect(materialSeeds).toEqual(source.woods.map(expectedSeed));
});

let temp: TempLibrary;
beforeEach(() => {
  temp = tempLibrary();
});
afterEach(() => {
  temp.dispose();
});

test('a new library holds exactly the seeded materials', () => {
  const rows = temp.library.db.select().from(material).orderBy(asc(material.code)).all();
  const withoutIds = rows.map((row) => {
    const { id, ...rest } = row;
    expect(id).toHaveLength(26);
    return rest;
  });
  // Seeded rows are woods, never added by the owner (D12).
  const expected = source.woods
    .map((wood) => ({ ...expectedSeed(wood), isWood: true, addedAt: null }))
    .sort((a, b) => (a.code < b.code ? -1 : 1));
  expect(withoutIds).toEqual(expected);
});
