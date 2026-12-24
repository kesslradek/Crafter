/**
 * The library's materials (roadmap V1.9, D12): the read `GET /api/materials` and the command
 * `createMaterial`. A seeded wood comes from the design system's wood table and is never changed
 * here; a material the owner adds has a name and, if known, a density, and is never a wood (so
 * grain and rough size do not apply to a part made of it, D16).
 */
import { asc, material, ulid, type Library } from '@crafter/schema';
import type { CreateMaterialResponse, Material, MaterialList } from '@crafter/schema/api';
import { slugOf } from './design-files.ts';
import { failure, type Failure } from './designs.ts';

type MaterialRow = typeof material.$inferSelect;

export const materialOf = (row: MaterialRow): Material => ({
  code: row.code,
  name: row.name,
  isWood: row.isWood,
  addedAt: row.addedAt,
  latinName: row.latinName,
  czechName: row.czechName,
  isCommon: row.isCommon,
  densityKgM3: row.densityKgM3,
  hardnessKn: row.hardnessKn,
  steamBendingRating: row.steamBendingRating,
  outdoorRating: row.outdoorRating,
  durabilityClassMin: row.durabilityClassMin,
  durabilityClassMax: row.durabilityClassMax,
  outdoorNote: row.outdoorNote,
  cautionNote: row.cautionNote,
  typicalUses: [...row.typicalUses],
});

const sortName = (name: string) => name.toLocaleLowerCase('en');
const byName = (a: MaterialRow, b: MaterialRow) =>
  sortName(a.name) < sortName(b.name) ? -1 : sortName(a.name) > sortName(b.name) ? 1 : 0;

/** `GET /api/materials`: the woods by name, then the owner's materials by name. */
export function listMaterials(library: Library): MaterialList {
  const rows = library.db.select().from(material).orderBy(asc(material.name)).all();
  const woods = rows.filter((row) => row.isWood).sort(byName);
  const others = rows.filter((row) => !row.isWood).sort(byName);
  return { ok: true, materials: [...woods, ...others].map(materialOf) };
}

/** Two names that differ only in case and spacing are the same material. */
const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en') ===
  b.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

/**
 * The lookup code of a new material: the slug of its name (`lookupCodePattern`: a letter first,
 * then letters, digits and hyphens), `m-` in front when the name starts with a digit, a number
 * after when it is taken. Never shown as identity to a person; the name is.
 */
function codeFor(name: string, taken: ReadonlySet<string>): string {
  const slug = slugOf(name);
  const base = slug === '' ? 'material' : /^[a-z]/.test(slug) ? slug : `m-${slug}`;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** `createMaterial` (D12): a name and, if known, a density. One transaction. */
export function createMaterial(
  library: Library,
  input: { readonly name: string; readonly densityKgM3?: number | null | undefined },
  now: Date,
): CreateMaterialResponse | Failure {
  return library.db.transaction((tx): CreateMaterialResponse | Failure => {
    const rows = tx.select().from(material).all();
    const clash = rows.find((row) => sameName(row.name, input.name));
    if (clash !== undefined) {
      return failure(
        'material-name-taken',
        `The library already has the material ${clash.name}. Choose it, or give the new one another name.`,
      );
    }
    const row = tx
      .insert(material)
      .values({
        id: ulid(),
        code: codeFor(input.name, new Set(rows.map((r) => r.code))),
        name: input.name.trim().replace(/\s+/g, ' '),
        isWood: false,
        densityKgM3: input.densityKgM3 ?? null,
        typicalUses: [],
        addedAt: now.toISOString(),
      })
      .returning()
      .get();
    return { ok: true, material: materialOf(row) };
  });
}
