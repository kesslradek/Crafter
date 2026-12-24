import type { ReactNode } from 'react';

export type PaperColumn = {
  /** "Finished T × W × L". */
  readonly label: string;
  /** Its share of the width, in per cent; every table of a sheet has the same widths. */
  readonly widthPercent: number;
  /** Right-aligned quantities (`cr-num`), in the visible header. */
  readonly numeric?: boolean;
};

/**
 * The one visible header row of a sheet: a table of its own with only a head, hidden from
 * screen readers, because each material's table repeats its headers for them.
 */
export function PaperTableHeader({ columns }: { columns: readonly PaperColumn[] }) {
  return (
    <table className="cr-ptable" aria-hidden="true">
      <thead>
        <tr>
          {columns.map((c) => (
            <th
              key={c.label}
              className={c.numeric === true ? 'cr-num' : undefined}
              style={{ width: `${c.widthPercent}%` }}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
    </table>
  );
}

export type PaperTableProps = {
  /** The material: a `MaterialLabel` with its thickness and the count of pieces. */
  caption: ReactNode;
  columns: readonly PaperColumn[];
  /** The rows: `TableRow`s of `Cell`s, as on screen. */
  children: ReactNode;
};

/**
 * One material's table on a printed sheet (`cr-ptable`): its caption over an `ink` rule, its
 * headers for screen readers only (`cr-ptable-quiet`), rows ruled and never filled.
 */
export function PaperTable({ caption, columns, children }: PaperTableProps) {
  return (
    <table className="cr-ptable">
      <caption>{caption}</caption>
      <thead className="cr-ptable-quiet">
        <tr>
          {columns.map((c) => (
            <th key={c.label} scope="col" style={{ width: `${c.widthPercent}%` }}>
              <span className="cr-sr-only">{c.label}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
