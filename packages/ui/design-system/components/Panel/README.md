# Panel

Holds one record or one group of results beside or above the main content. A panel is `surface-raised` with a `line` edge and `radius-lg`, and no shadow. Its head (`cr-panel-head`) puts the record's code and name on the left and a close button on the right. Groups inside it (`cr-panel-group`) are divided by a `line` and named in `overline`; a group head (`cr-group-head`) may add a caption under the name and one action at the end. A form inside a panel ends in `cr-panel-foot`: Cancel quiet, the saving action last.

A **section header** (`cr-section-head`) names a group of results: a heading, the status it groups as a badge, a count in `code`, then a `cr-grow` spacer and its actions. A long group that needs no attention collapses behind a disclosure button (`cr-disclose`) inside the heading, with `chevron-right` closed and `chevron-down` open, and `aria-expanded` set. A section's description (`cr-section-desc`) is `ink-muted` and no longer than `width-measure`.

You provide the heading, the status and count, the actions, and whether a group is open.

- Do keep one panel per record and one close button per panel.
- Do collapse only groups that need nothing from the user, such as unchanged parts.
- Don't put a shadow on a panel. Only things that float take `shadow-float`.
- Don't nest a panel inside a panel. Use a group.
