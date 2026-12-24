# Sheet

A printed sheet of the plan, A4 landscape (`print-page-width` × `print-page-height`, `print-margin` inside the edge), drawn for paper: borders and strokes only, never a fill, a tint or a ground, because browsers leave backgrounds out when printing and an office printer may print in grey. On screen it stands on `print-ground`, the white of the paper.

From top to bottom: the **head** (`cr-sheet-head`) names the document in `title`, then the design, code, revision and sheet ("sheet 1 of 2"), with the draft mark at the right, so a sheet torn across is still traceable from its top half; the **facts** (`cr-sheet-facts`) state what holds for the whole sheet, such as the target moisture content and how sizes are written; the **body** (`cr-sheet-body`) holds the paper tables; the **foot** (`cr-sheet-foot`) puts the legend at the bottom left and the title block at the bottom right.

You provide the document's name, the facts, the tables and the title block's fields. Keep one visible header row per sheet.

- Do set dimensions in `dimension-lg` and codes in `code-md`, so they read at arm's length.
- Do say "Draft" twice, in the draft mark and in the title block, while the revision is not released.
- Do say "Incomplete" in the draft mark and the title block when any row is crossed out, and how many rows on which sheets.
- Don't put a fill, a tint or a coloured status on paper. Use the paper forms: the dashed box, the crossed-out tick box.
