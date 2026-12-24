# SourceMark

Says where a size comes from when it is not the part's own box in the model. A size measured from the box is the rule and carries no mark. Two exceptions are marked, on screen and on paper, in a `caption` line under the size (`cr-source`) with an icon at 14:

- **From a parameter**: a length taken from a named parameter of the model, for a flexible or bent part whose box is not a length. The `dimension` icon and "Length only, from parameter" with the parameter's name in `code`. It is still the model's fact, read again at every import.
- **Typed**: a length typed in because the model has no parameter for it. The `edit` icon and "Typed in, not from the model". It is the one size that does not follow the model.

You provide which exception it is and, for a parameter, its name.

- Do mark every typed size, on screen and on paper.
- Don't mark a size that comes from the box. The mark is for exceptions only.
- Don't mark a rough size. It is the owner's choice of stock, and its column is headed as such.
