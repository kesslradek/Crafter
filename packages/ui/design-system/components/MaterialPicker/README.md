# MaterialPicker

Chooses a part's material from a list that shows each wood as its pictogram, its name and its grain swatch, which a native select cannot show. Closed, it looks like a select (`cr-picker-btn`): the pictogram, the name, the swatch and a chevron, or "None" in `ink-muted` when nothing is set. Open (`aria-expanded="true"`), a popover (`cr-pop`, `width-popover` wide, `shadow-float`) holds a search field and the options.

Each option (`cr-option`) is a real radio input inside its label: the pictogram, the name in `body` with its density and hardness in `caption` under it (`cr-option-text`), and the swatch (`cr-picker-swatch`). The chosen option is `accent-soft` with an `accent-text` edge; hover is `surface-sunken`; keyboard focus shows the focus ring. `cr-option-selected`, `cr-option-hover` and `cr-option-focus` draw those states without the pointer, for a specimen.

You provide the options grouped under a `legend` in `overline` ("Woods · 18"), the chosen one, and where the popover opens: in the part panel it opens to the left, so the rest of the record stays readable.

- Do show the swatch only here, where a material is being chosen. Everywhere else a wood is its pictogram and its name.
- Do let the search match the name, the Latin name and the Czech name.
- Don't use the picker for a list without pictures. Use a select.
