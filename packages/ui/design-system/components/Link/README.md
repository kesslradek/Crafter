# Link

Text that goes somewhere or does one small thing, set in `accent-text` and underlined, `ink` on hover. `cr-link` makes a button read as a link: use it for an action inside a sentence or under a value, such as "Take its length from a parameter…". A plain anchor in running text needs no class. The link takes the size of the text round it; give it a type class (`cr-t-body`, `cr-t-caption`) when it stands alone, and it keeps that size.

You provide the words, which say where it goes or what it does, and an `href` or a click handler.

- Do use a link for a secondary step; use a button for the action the view is for.
- Do end the words with "…" when the link opens a dialog or a picker.
- Don't write "click here". Name the place or the action.
