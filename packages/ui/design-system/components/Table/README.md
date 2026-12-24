# Table

Lays out rows of records: parts, solids, checks. A plain table on `surface-raised` with a `line` hairline round it and between rows, `radius-lg` corners and a header row in `label` on `surface`, `ink-muted`. Cells are in `body`; give a cell `cr-t-dimension` for figures and `cr-t-code` for IDs, and it keeps that style.

A row's name is a real button (`cr-rowbtn`) that selects the row. The selected row (`cr-row-selected`) is `accent-soft` with an `accent-text` edge and its name at weight 600; only the one row whose details are open is selected. Hover is `surface-sunken`. A ticked checkbox does not tint its row: the tick is the mark. Inside a selected row, ticks and radio marks are drawn in `accent-text`, as on any tint.

Variants: `cr-table-compact` (`space-2` above and below each cell), `cr-table-fixed` (equal column widths across several tables), `cr-num` on a cell (right-aligned figures). A cell with a value and the value it had stacks them in `cr-cell` with `cr-was` under the value. A long list goes in `cr-table-scroll`, whose height you set (`height-list` beside the viewer), with a `cr-table-group` head before each table.

You provide the columns, the rows, which row is selected, and a `cr-table-wrap` round a table that may be wider than its column.

- Do set every figure in `cr-t-dimension` with its unit, and every ID in `cr-t-code`.
- Do scroll a wide table inside `cr-table-wrap` rather than shrink its figures.
- Do give a checkbox column a label for each box, hidden with `cr-sr-only`.
- Don't tint a row for being ticked, and don't select more than one row.
- Don't use a table for a single record's fields. That is a property list.
