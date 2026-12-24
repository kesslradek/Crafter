# IconButton

A button that is only an icon, for toolbars and row ends. A tool that stays on, such as section view, is pressed: `aria-pressed="true"` gives it an `accent-soft` face and an `accent-text` border.

You provide one icon, an `aria-label`, and a tooltip naming the action. Group viewer tools in `cr-toolbar`.

- Do give every icon button a tooltip with the same words as its label.
- Do use the pressed state for modes that stay on; use a plain press for one-off actions.
- Don't use an icon alone for delete, release or anything that changes the plan. Those get a labelled button.
