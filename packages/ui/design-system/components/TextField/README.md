# TextField

A labelled field for one line of text. Its **dimension** form (`cr-dim`) is for figures: the value is right-aligned in `font-mono` and the unit sits in a fixed suffix, so the unit can never be forgotten or mistyped.

You provide the label, the value, and optional help text under the field. For a dimension you also provide the unit.

- Do put the label above the field and keep it visible when the field is filled.
- Do say what is wrong and name the value in an error: "P-03 is already used."
- Don't use placeholder text as the label, or to carry an instruction.
- Don't let a dimension field accept a value without a unit.
