# FileField

Attaches a file, such as the FreeCAD model of a design. It is a `surface-raised` box with a `line-strong` edge (`cr-file`): the `model` icon at 24, the file's name in `code` with what it is in `caption` under it (`cr-file-text`), and a secondary button that opens the browser's file chooser. The browser gives Crafter the file's name and bytes, never its folder, so only the name shows.

A refused file (`cr-file-invalid`) takes a 2px `danger` edge and an error line (`cr-error`): the `warning` icon and a sentence in `danger` that names the file and says what to choose instead. The same error line goes under a group of fields whose values disagree.

You provide the label above the box, the file's name and size once chosen, the button's words, and the error.

- Do name the file in the error: "sconce_sketch.png is not a FreeCAD file. Choose a file that ends in .FCStd."
- Do change the button to "Choose another file…" once a file is chosen.
- Don't show a path. Crafter does not know it.
