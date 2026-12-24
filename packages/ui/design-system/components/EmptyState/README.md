# EmptyState

Fills a view that has nothing to show yet, and says how to fill it. An icon at 24, a title in `title`, one or two sentences in `body` that say what is missing and what it is for, and the one action that fixes it as the primary button (`cr-empty-actions`). A link to help may follow the button. It is at most `width-empty` wide and sits at the top left of the empty area.

You provide the icon, the title that names what is missing ("No model attached"), the sentence, the action and an optional help link.

- Do make the fixing action the view's one primary button.
- Do name what is missing in the title, not "Nothing here".
- Don't use an empty state for a failure. That is a danger notice.
