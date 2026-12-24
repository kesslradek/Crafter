# TitleBlock

The block at the bottom right of every printed sheet, as on a drawing, that identifies the sheet. It holds the fields FR-01 names and the identifying fields of ISO 7200, in this order and in two rows: Design (three columns wide), Code, Revision, Sheet; then Document, Status, Issue date, Author, Units, General tolerance. It is `print-titleblock` wide inside a 2px `ink` frame (`border-heavy`), with 1px `ink` rules between fields.

Each field (`cr-tb`) is its label in `caption`, `ink-muted` (`cr-tb-label`), over its value. The design's name is in `title` (`cr-tb-word`). Code, revision and sheet are the largest figures, in `code-lg`, because they are what traces a loose sheet. The status is the word Draft in a 2px frame (`cr-tb-draft`) while the revision is not released, with "Incomplete" in `caption` under it when rows are crossed out. The issue date is ISO 8601 with the time, because a draft can be printed twice in a day with different contents.

You provide the ten values, in the order above. The block's rules depend on that order.

- Do fill every field. A field that is not decided says so: "Not stated yet".
- Don't add or reorder fields without changing the block.
- Don't print a title block without the issue time.
