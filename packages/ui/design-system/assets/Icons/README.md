# Icons

Crafter's own icon set: 50 line icons drawn on a 24px grid with a 1.5px stroke, round caps and round joins, no fills except the dot in `status-reserved`. Each file is a single-ink SVG in `espresso` (#4A3626), so it shows correctly on `surface`, `surface-raised` and every soft tint. To recolour an icon, inline its paths and set the stroke; in the component bundle, `Crafter.icon(name)` returns the same drawing in `currentColor`.

Use icons at 16, 20 or 24px. Pair every icon with a word unless it sits in a toolbar, where it needs a tooltip.

## Actions

- `add.svg` — Add a part, note, step or placeholder.
- `close.svg` — Close a panel or dismiss.
- `check.svg` — Done, confirmed, pressed filter.
- `search.svg` — Search designs and parts.
- `edit.svg` — Edit details.
- `delete.svg` — Delete; always with a confirmation.
- `export.svg` — Export a file or a trade pack.
- `print.svg` — Print sheets.
- `more.svg` — Further actions menu.
- `chevron-right.svg` — Open a row or go deeper.
- `chevron-down.svg` — Open a select or expand a group.
- `undo.svg` — Undo the last change.
- `photo.svg` — Add or view a photo.
- `show.svg` — Layer or item is visible.
- `hide.svg` — Layer or item is hidden.
- `lock.svg` — Layer locked; revision released.
- `unlock.svg` — Layer editable; revision in draft.
- `isolate.svg` — Show only the selection.

## Viewer

- `rotate.svg` — Reset or orbit the 3D view.
- `zoom-fit.svg` — Fit the model in view.
- `section.svg` — Section view on or off.
- `explode.svg` — Exploded view on or off.

## Objects

- `design.svg` — A design (the lamp).
- `part.svg` — A part.
- `joint.svg` — A joint between parts.
- `material.svg` — Materials and hardware.
- `steps.svg` — Build steps.
- `check-sheet.svg` — Checks and the check sheet.
- `build.svg` — A build: one physical piece.
- `issue.svg` — An issue raised during a build.
- `note.svg` — A note or remark.
- `placeholder.svg` — A placeholder: needed, not yet decided.
- `layers.svg` — The layer list.
- `dimension.svg` — A dimension or key parameter.
- `drawing.svg` — A drawing sheet.
- `revision.svg` — Revisions and what changed.
- `model.svg` — A FreeCAD model file (.FCStd): attaching it, its state, an empty view without one.

## Layers

- `layer-base.svg` — Shared base layer.
- `layer-wood.svg` — Wood layer.
- `layer-electrical.svg` — Electrical layer.
- `layer-stone.svg` — Stone and metal layer.
- `layer-finish.svg` — Finish layer.
- `warning.svg` — Safety layer; a warning note.

## Note kinds

- `instruction.svg` — Note kind: instruction.
- `question.svg` — Note kind: question, open until answered.
- `decision.svg` — Note kind: decision.

## Statuses

- `status-open.svg` — Status: open. Dashed, hollow.
- `status-reserved.svg` — Status: reserved. Solid ring, dot.
- `status-resolved.svg` — Status: resolved or passed.
- `status-fail.svg` — Status: failed or clashing.
