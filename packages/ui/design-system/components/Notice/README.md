# Notice

A message inside the page that says what happened and what to do next. It is a sentence or two, never a status alone, so it is not a badge.

- **Raised** (no modifier): `surface-raised` with a `line-strong` edge. Plain information before an action.
- **Quiet** (`cr-notice-quiet`): `surface-sunken`, no edge. Background facts that need no action.
- **Good** (`cr-notice-good`): `good-soft` with a `good` icon. A settled result, after a write.
- **Open** (`cr-notice-open`): a dashed `accent-text` edge and no fill, like the Open badge. Something to act on outside Crafter.
- **Danger** (`cr-notice-danger`): `danger-soft` with a `danger` edge, and the solid danger badge in its head. A failure.

You provide the first line in `body-strong`, the sentence after it in `body`, an optional icon before the body, and at most one or two actions in `cr-notice-actions`. Use `role="status"` for a result, `role="alert"` for a failure and `role="note"` for information.

- Do say what happened, then what to do: "FreeCAD was not found. Install FreeCAD 26.3, or choose where its freecadcmd is in Settings."
- Do say when nothing changed: "Nothing in the plan changed."
- Don't use the `warning` icon in a notice. It is kept for safety.
- Don't stack more than two notices above one view.
