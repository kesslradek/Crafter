# PaperTable

The table of a printed sheet. One table per material, each with the material as its caption (a material label in `heading`, the thickness, and the count of pieces) over a 1px `ink` rule. Only the first table on a sheet shows the header row, in `label` over a 2px `ink` rule; the tables after it repeat their headers for screen readers only (`cr-ptable-quiet`), so the sheet has one visible header row. All tables share `table-layout: fixed` and the same column widths, so the columns line up down the sheet.

Rows are ruled with 1px `line-strong` and nothing else: no fills, no zebra. Quantities and sizes are in `dimension-lg`, codes in `code-md`, the grain mark stacked over its figure, and notes in `caption`. Cell padding is `space-2` by `print-cell`.

You provide the columns with their widths, one table per material, and the rows.

- Do right-align quantities with `cr-num`.
- Do cross out the tick box of an incomplete row and box its missing value.
- Don't shade rows or columns. On paper a row is told apart by its rule alone.
