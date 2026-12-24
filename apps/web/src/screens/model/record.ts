// What the panel says about a part's record, worked out from the server's answer only: the rules
// (D13 to D17) are the server's and `packages/domain`'s; this file only words their results.
import type { Material, PartRecordResponse } from '@crafter/schema/api';
import { woodNames, type MaterialOption, type PlainMaterialOption, type WoodName } from '@crafter/ui';
import { formatLengthMm, formatTwlMm } from '../../app/format.ts';
import { kindName } from '../../app/labels.ts';
import { formatSizeMm } from '../../viewer/format.ts';

export type PartRecord = PartRecordResponse['part'];

const isWoodName = (code: string): code is WoodName => (woodNames as readonly string[]).includes(code);

/** A wood as the picker shows it: pictogram, name, density and hardness. */
export function woodOption(material: Material): MaterialOption | null {
  if (!material.isWood || !isWoodName(material.code)) return null;
  const facts = [
    material.densityKgM3 === null ? null : `${material.densityKgM3} kg/m³`,
    material.hardnessKn === null ? null : `${material.hardnessKn.toFixed(1)} kN`,
  ].filter((fact) => fact !== null);
  return { wood: material.code, name: material.name, facts: facts.join(' · ') };
}

/** One of the owner's materials (D12): no pictogram, no swatch. */
export function plainOption(material: Material): PlainMaterialOption | null {
  if (material.isWood) return null;
  return {
    id: material.code,
    name: material.name,
    facts: material.densityKgM3 === null ? 'Added by you' : `${material.densityKgM3} kg/m³ · added by you`,
  };
}

/** The figure the grain runs along, when it is known. */
export function grainLength(record: PartRecord): number | null {
  const { grain } = record.resolved;
  return grain.state === 'default' || grain.state === 'chosen' ? grain.lengthMm : null;
}

/** "Oak, European, made, grain along 473.4 mm": the record in one line, for a follower and the split dialog. */
export function recordSummary(record: PartRecord): string {
  const words: string[] = [];
  words.push(record.record.material?.name ?? 'no material');
  if (record.record.kind !== null) words.push(kindName(record.record.kind).toLowerCase());
  const along = grainLength(record);
  if (along !== null) words.push(`grain along ${formatLengthMm(along)}`);
  const { dimensions } = record.resolved;
  if (dimensions.kind === 'length-only') words.push(`${formatLengthMm(dimensions.lengthMm)} long`);
  return words.join(', ');
}

/** The finished size as the cut list gives it, in words, or null when there is none. */
export function dimensionsText(record: PartRecord['resolved']['dimensions']): string | null {
  switch (record.kind) {
    case 'measured':
      return formatTwlMm(record.thicknessMm, record.widthMm, record.lengthMm);
    case 'unordered':
      return formatSizeMm(record.sizesMm);
    case 'length-only':
      return formatLengthMm(record.lengthMm);
    case 'no-length':
    case 'no-geometry':
      return null;
  }
}

/** Why grain and rough size are not asked for, in the read view (D16). */
export function grainNotUsed(record: PartRecord): string | null {
  const { grain, lengthSource } = record.resolved;
  if (!lengthSource.isBoxTheSize)
    return 'Not used: its box is not its size, so the grain runs along its length';
  if (grain.state !== 'not-applicable') return null;
  return grain.why === 'not-made' ? 'Not used for a part that is not made' : 'Only for a wood';
}

/** The three measured sizes, longest first, each with the index the grain command needs. */
export function grainChoices(record: PartRecord): { sizeIndex: number; lengthMm: number }[] {
  const size = record.fromModel?.finishedSize;
  if (size === undefined || size === null) return [];
  return [2, 1, 0].map((sizeIndex) => ({ sizeIndex, lengthMm: size.sizesMm[sizeIndex] ?? 0 }));
}

/** Parses a figure typed in millimetres: "55", "55.5", "55,5". */
export function parseMm(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
}
