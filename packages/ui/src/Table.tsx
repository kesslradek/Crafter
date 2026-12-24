import type { CSSProperties, ReactNode } from 'react';
import { cx, Text } from './Text.tsx';

/** Round a table that may be wider than its column, so it scrolls instead of shrinking its figures. */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="cr-table-wrap">{children}</div>;
}

export type TableProps = {
  /** `space-2` above and below each cell. */
  compact?: boolean;
  /** Equal column widths across several tables (`table-layout: fixed`). */
  fixed?: boolean;
  children: ReactNode;
};

/** Rows of records: the design system's Table (`cr-table`). Its rows are `TableRow`s of `Cell`s. */
export function Table({ compact = false, fixed = false, children }: TableProps) {
  return (
    <table className={cx('cr-table', compact && 'cr-table-compact', fixed && 'cr-table-fixed')}>
      {children}
    </table>
  );
}

/**
 * A row's state:
 * - `selected`: the one row whose details are open (`cr-row-selected`). Never more than one.
 * - `hover`: draws the hover ground without the pointer (`cr-row-hover`), for a specimen.
 */
export type RowState = 'selected' | 'hover';

const rowClass = (state: RowState | undefined): string | undefined => {
  switch (state) {
    case undefined:
      return undefined;
    case 'selected':
      return 'cr-row-selected';
    case 'hover':
      return 'cr-row-hover';
  }
};

export type TableRowProps = {
  state?: RowState;
  /**
   * The row's text in `ink-muted` (`cr-muted` on the row): a record that is there but set aside,
   * such as a part hidden from the drawing. Never the only sign of it: the row also says so in words.
   */
  muted?: boolean;
  children: ReactNode;
};

/** A table row. A ticked checkbox does not tint it; only `selected` does. */
export function TableRow({ state, muted = false, children }: TableRowProps) {
  return <tr className={cx(rowClass(state), muted && 'cr-muted') || undefined}>{children}</tr>;
}

/**
 * How a cell is set:
 * - `code`: an ID (`cr-t-code`)
 * - `dimension`: a figure with its unit (`cr-t-dimension`)
 * - `plain`: no type class; the content brings its own
 */
export type CellKind = 'code' | 'dimension' | 'plain';

export type CellProps = {
  kind?: CellKind;
  /** Right-aligned figures (`cr-num`). */
  numeric?: boolean;
  /** A header cell: `col` in the head, `row` for the cell that names its row. */
  header?: 'col' | 'row';
  /** The column's share of the table's width, in per cent; on a head cell. */
  widthPercent?: number;
  children: ReactNode;
};

const kindClass = (kind: CellKind): string | undefined => {
  switch (kind) {
    case 'code':
      return 'cr-t-code';
    case 'dimension':
      return 'cr-t-dimension';
    case 'plain':
      return undefined;
  }
};

/** A table cell: `<td>`, or `<th scope>` for a header. */
export function Cell({ kind = 'plain', numeric = false, header, widthPercent, children }: CellProps) {
  const className = cx(numeric && 'cr-num', kindClass(kind)) || undefined;
  const style: CSSProperties | undefined =
    widthPercent === undefined ? undefined : { width: `${widthPercent}%` };
  if (header === undefined) {
    return (
      <td className={className} style={style}>
        {children}
      </td>
    );
  }
  return (
    <th scope={header} className={className} style={style}>
      {children}
    </th>
  );
}

export type RowButtonProps = {
  /** The row's name: "Ring segment 1". */
  label: string;
  /** Whether this row is the selected one. */
  selected: boolean;
  onSelect: () => void;
};

/** A row's name as a real button that selects the row (`cr-rowbtn`, `aria-pressed`). */
export function RowButton({ label, selected, onSelect }: RowButtonProps) {
  return (
    <button className="cr-rowbtn" type="button" aria-pressed={selected ? 'true' : 'false'} onClick={onSelect}>
      {label}
    </button>
  );
}

/** Stacks a cell's content (`cr-cell`): a name over its object name, a value over the value it had. */
export function CellStack({ children }: { children: ReactNode }) {
  return <div className="cr-cell">{children}</div>;
}

/** Puts a cell's content on one line (`cr-cell-row`). */
export function CellRow({ children }: { children: ReactNode }) {
  return <div className="cr-cell-row">{children}</div>;
}

/** A cell's actions, at its end (`cr-cell-actions`). */
export function CellActions({ children }: { children: ReactNode }) {
  return <div className="cr-cell-actions">{children}</div>;
}

/** A figure and the figure it had before, stacked (`cr-cell` with `cr-was`): "50 × 60 mm, was 45 × 60 mm". */
export function WasValue({ value, was }: { value: string; was: string }) {
  return (
    <CellStack>
      <Text style="dimension">{value}</Text>
      <span className="cr-was">
        <Text style="caption">was</Text>
        <Text style="dimension">{was}</Text>
      </span>
    </CellStack>
  );
}

export type TableScrollProps = {
  /** Names the region for screen readers, with its count: "Parts, 9". */
  label: string;
  /** The region's height, as a CSS length made of tokens (`var(--height-list)` beside the viewer). */
  height: string;
  /** Its width, the same way, when the column does not set it. */
  width?: string;
  /** `TableGroupHead`s, each followed by its `Table`. */
  children: ReactNode;
};

/** A long list that scrolls inside its own box (`cr-table-scroll`), reachable by keyboard. */
export function TableScroll({ label, height, width, children }: TableScrollProps) {
  return (
    // A scrolling region must be focusable to be scrolled by keyboard.
    <div className="cr-table-scroll" style={{ width, height }} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

export type TableGroupHeadProps = {
  /** What the group is: a layer label, or a label over a caption. */
  children: ReactNode;
  count: number;
  /** The group's actions, after the count on one line (`cr-cell-row`): a show or hide icon button. */
  actions?: ReactNode;
};

/** The head before each table in a `TableScroll` (`cr-table-group`): what the group is, and how many. */
export function TableGroupHead({ children, count, actions }: TableGroupHeadProps) {
  const counted = (
    <Text style="code" muted>
      {count}
    </Text>
  );
  return (
    <div className="cr-table-group">
      {children}
      {actions === undefined ? (
        counted
      ) : (
        <div className="cr-cell-row">
          {counted}
          {actions}
        </div>
      )}
    </div>
  );
}

/** The head row group. `hidden` keeps it for screen readers only (`cr-sr-only`), as in a compact list. */
export function TableHead({ hidden = false, children }: { hidden?: boolean; children: ReactNode }) {
  return <thead className={hidden ? 'cr-sr-only' : undefined}>{children}</thead>;
}
