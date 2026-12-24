# PropertyList

Shows one record's fields and their values, two columns wide: the field name in `label`, `ink-muted`, and the value beside it, aligned on the first line of text. It is a `dl` (`cr-props`). A value with a note under it stacks them in `cr-val`; a value made of marks and words, such as a pictogram and a material, runs in `cr-val-row`.

You provide the field names and values. Set figures in `cr-t-dimension`, IDs and object names in `cr-t-code`, and an empty value as plain `ink-muted` text that says what is missing ("Not set").

- Do say where a value comes from in a caption under it when it is not obvious: "Measured along the part, not along the model's axes".
- Do group a record's fields by where they come from: from the model, your record, the cut list.
- Don't use a property list for several records. That is a table.
- Don't show an empty value as a dash or a blank.
