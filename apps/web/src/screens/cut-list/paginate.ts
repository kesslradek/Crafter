// Laying the cut list out on A4 sheets (roadmap V1.10, D3, D18, D19): which rows go on which
// sheet, so that "sheet n of m" is true. Pure: it takes heights the browser measured and returns
// the sheets. Rules (design system README, "Print"; PaperTable README):
// - every sheet with a table starts with the one visible header row;
// - a row never splits across sheets;
// - a material's table carries its caption on every sheet it is on, marked as continued after the first;
// - a caption is never left at the foot of a sheet without its first row;
// - the closing line that accounts for the parts not on the list goes at the end of the last sheet,
//   on a sheet of its own only when it does not fit there.

export type PaginationInput = {
  /** The height the sheet's body offers, between the facts and the foot. */
  readonly bodyPx: number;
  /** The visible header row. */
  readonly headerPx: number;
  /** Per material, in the list's order: its caption and each row, as measured. */
  readonly groups: readonly { readonly captionPx: number; readonly rowsPx: readonly number[] }[];
  /** The closing line. */
  readonly closingPx: number;
};

export type SheetBlock = {
  readonly group: number;
  /** Indexes into the group's rows, in order. */
  readonly rows: readonly number[];
  /** The group began on an earlier sheet. */
  readonly continued: boolean;
};

export type SheetLayout = {
  readonly blocks: readonly SheetBlock[];
  /** The closing line is on this sheet (the last one). */
  readonly closing: boolean;
};

export function paginate(input: PaginationInput): SheetLayout[] {
  const sheets: { blocks: { group: number; rows: number[]; continued: boolean }[]; closing: boolean }[] = [];
  let current: (typeof sheets)[number] = { blocks: [], closing: false };
  let used = 0;
  const startSheet = () => {
    if (current.blocks.length > 0 || current.closing) sheets.push(current);
    current = { blocks: [], closing: false };
    used = 0;
  };

  input.groups.forEach((group, g) => {
    let block: { group: number; rows: number[]; continued: boolean } | null = null;
    group.rowsPx.forEach((rowPx, r) => {
      const opening =
        block === null ? group.captionPx + (current.blocks.length === 0 ? input.headerPx : 0) : 0;
      const fits = used + opening + rowPx <= input.bodyPx;
      // A sheet that is empty takes the row whatever its height: a row never splits, and is never dropped.
      if (!fits && (current.blocks.length > 0 || block !== null)) {
        startSheet();
        block = null;
      }
      if (block === null) {
        if (current.blocks.length === 0) used += input.headerPx;
        used += group.captionPx;
        block = { group: g, rows: [], continued: r > 0 };
        current.blocks.push(block);
      }
      block.rows.push(r);
      used += rowPx;
    });
  });

  if (used + input.closingPx > input.bodyPx && current.blocks.length > 0) startSheet();
  current.closing = true;
  sheets.push(current);
  return sheets;
}

/**
 * The draft mark's sentence for one sheet (design system README, "Print"): what not being released
 * means, and for an incomplete list how many rows are crossed out on which sheets (D18).
 */
export function draftSentence(revision: string, crossedPerSheet: readonly number[], sheet: number): string {
  const total = crossedPerSheet.reduce((sum, n) => sum + n, 0);
  if (total === 0)
    return `${revision} is not released: its sizes may still change. Before you cut, check that this is the latest print.`;
  const parts = crossedPerSheet
    .map((n, i) => ({ n, i }))
    .filter(({ n }) => n > 0)
    .map(({ n, i }) => `${n} on ${i === sheet ? 'this sheet' : `sheet ${i + 1}`}`);
  const where =
    parts.length === 1
      ? crossedPerSheet[sheet] === total
        ? 'all on this sheet'
        : (parts[0] ?? '')
      : listed(parts);
  return `Incomplete: ${total === 1 ? '1 row is' : `${total} rows are`} crossed out, ${where}. Do not cut ${total === 1 ? 'it' : 'them'} from this print.`;
}

const listed = (items: readonly string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;
