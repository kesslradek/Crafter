# Slider

Sets a value you judge by eye: how far the exploded view opens, how strongly other layers dim. The filled part is `accent`; the thumb is a `surface-raised` disc with an `ink` ring. The current value always shows beside the label in `font-mono`, with its unit.

You provide the label, the range, the step and the unit. Call `Crafter.mount()` once so the fill follows the thumb.

- Do use a slider only for view settings.
- Don't use a slider for a dimension of the piece. Dimensions are typed into a dimension field, exactly.
