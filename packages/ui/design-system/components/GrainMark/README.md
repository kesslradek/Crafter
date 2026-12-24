# GrainMark

Shows which way the grain runs, beside the size it runs along. Finished sizes are written thickness × width × length, and length is always the size along the grain, even when it is not the longest; the grain mark repeats that figure next to a board face with the grain arrow, so a mitred or tilted part is cut with the grain from the figure alone. When the length is shorter than the width, the face is drawn wide and the arrow runs across it.

The drawing comes from `Crafter.mark('grain-along')` or `Crafter.mark('grain-across')`, or from an element with `data-mark` that `Crafter.mount()` fills; it is 32 × 24, drawn like an icon, in `currentColor`. On screen the figure sits beside the drawing (`cr-grainmark`); on paper it sits under it (`cr-grainmark-stack`).

You provide the direction, the figure with its unit, and a label for the drawing ("Grain along the length").

- Do set the figure in `dimension`, with its unit.
- Do show a grain mark only for a made part whose material is a wood. Elsewhere write "Not wood" or, with no material, "Not known".
- Don't show a grain mark until the grain is known. Until it is chosen, show the missing value "Not chosen".
