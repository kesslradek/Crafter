# Button

Starts an action. **Primary** is the espresso fill (`ink` with `ink-inverse` text) and appears once per view, for the thing the view is for: "Release plan", "Mark step done". **Secondary** is a `surface-raised` face with a `line-strong` border. **Quiet** has no face until hovered. **Danger** is a `danger` fill for deleting.

You provide the label, the variant class (`cr-btn-primary`, `cr-btn-secondary`, `cr-btn-quiet`, `cr-btn-danger`) and optionally one leading icon. Add `cr-btn-touch` in the workshop and phone views.

- Do start the label with a verb and use sentence case: "Export pack".
- Do keep one primary button per view.
- Don't make a copper button. Copper marks what is selected, not what you press.
- Don't use danger for anything that can be undone.
