// The order and selection of the unlinked solids before they are confirmed (D10): codes are handed
// out in the order of the list, and are permanent. Pure functions over plain data.

/** The list after one row moved one place up or down; unchanged at either end. */
export function moved(order: readonly string[], name: string, by: -1 | 1): string[] {
  const from = order.indexOf(name);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return [...order];
  const next = [...order];
  const other = next[to];
  if (other === undefined) return next;
  next[to] = name;
  next[from] = other;
  return next;
}

/**
 * The order kept across a read again: names still listed keep their places, names gone drop out,
 * new names go at the end in the order the read gives them.
 */
export function keptOrder(previous: readonly string[], listed: readonly string[]): string[] {
  const present = new Set(listed);
  const kept = previous.filter((name) => present.has(name));
  const known = new Set(kept);
  return [...kept, ...listed.filter((name) => !known.has(name))];
}

/**
 * The code each selected solid will get: the next free codes (`nextPartCodes`, as many as there
 * are solids) handed out to the selected rows in list order. Unselected rows get none.
 */
export function codesInOrder(
  order: readonly string[],
  selected: ReadonlySet<string>,
  nextPartCodes: readonly string[],
): Map<string, string> {
  const codes = new Map<string, string>();
  let i = 0;
  for (const name of order) {
    if (!selected.has(name)) continue;
    const code = nextPartCodes[i];
    if (code !== undefined) codes.set(name, code);
    i += 1;
  }
  return codes;
}
