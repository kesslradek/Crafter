# Chip

A small pill you press to filter a list or to show and hide a layer.

A **filter chip** is pressed (`aria-pressed="true"`) or not. Pressed adds a tick, an `accent-soft` face and an `accent-text` border.

A **layer chip** carries the layer's swatch, its icon and its name, then an eye for shown or hidden. The safety layer's chip shows a lock in place of the eye, because it cannot be hidden.

You provide the label and the state; for a layer, also its swatch class and icon.

- Do show a layer as swatch, icon and name together.
- Don't identify a layer by its colour alone.
- Don't use chips for statuses. A status is a badge and cannot be pressed.
