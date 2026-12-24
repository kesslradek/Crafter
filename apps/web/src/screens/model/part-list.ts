// The model view's part list (artboard C): the plan's parts grouped by layer, each group in the
// order of its first part's code, parts by code. The finder matches a code or a name.
import type { DesignPartsResponse } from '@crafter/schema/api';

export type ListedPart = DesignPartsResponse['parts'][number];

export interface LayerGroup {
  readonly layerCode: string;
  readonly parts: readonly ListedPart[];
}

const byCode = (a: ListedPart, b: ListedPart) => a.code.localeCompare(b.code);

/** Whether a part matches what was typed in "Find a part": its code or its name, case ignored. */
export function matchesFind(part: ListedPart, find: string): boolean {
  const needle = find.trim().toLowerCase();
  if (needle === '') return true;
  return part.code.toLowerCase().includes(needle) || (part.label ?? '').toLowerCase().includes(needle);
}

export function groupByLayer(parts: readonly ListedPart[], find: string): LayerGroup[] {
  const groups = new Map<string, ListedPart[]>();
  for (const part of [...parts].sort(byCode)) {
    if (!matchesFind(part, find)) continue;
    const group = groups.get(part.layerCode);
    if (group === undefined) groups.set(part.layerCode, [part]);
    else group.push(part);
  }
  // Insertion order is the order of each group's lowest code.
  return [...groups].map(([layerCode, members]) => ({ layerCode, parts: members }));
}
