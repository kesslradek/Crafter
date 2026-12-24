# Dialog

Asks for one decision that must be made before anything else, over the page. It floats on a `scrim` that covers the whole page, so it is the one panel that takes `shadow-float`. The title is in `title`, the body in `body`, and the actions sit at the foot under a `line`: Cancel quiet, the confirming action last.

The confirming action is the **ink primary** for a write that can be undone or repeated, such as writing IDs into the model file, and the **danger** button for a deletion. A dialog is at most `width-dialog` wide; give a short one a smaller `max-width`.

You provide the title as a question that names the thing ("Delete the record of P-027, Cable gripper 3?"), the body that says what will happen and what will not, the two actions, and a close button with its own label. Use `role="dialog"`, `aria-modal="true"`, and point `aria-labelledby` and `aria-describedby` at the title and the body. `cr-scrim` is fixed to the window; `cr-scrim-contained` keeps it inside a positioned box, for a specimen.

- Do say in the body what is not touched: "The model file is not touched."
- Do name the action on the button: "Delete P-027", "Write 2 IDs".
- Don't open a dialog for information. Use a notice.
- Don't put a second primary button in a dialog, or a dialog on a dialog.
