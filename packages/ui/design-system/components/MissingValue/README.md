# MissingValue

Shows a value that a complete row needs and does not have yet: no material, no length, grain not chosen, moisture content not set. It is the Open state, named by what is missing.

- **On screen** (`cr-missing`): the Open badge with the missing thing as its word ("No length"), a `caption` under it that says why, and, where Crafter can help, a link that fixes it.
- **On paper** (`cr-missing-paper`): the word in `body-strong` and the reason in `caption`, inside a 1.5px dashed `ink` box (`border-mark`), the paper form of Open. `cr-missing-paper-inline` puts the word and the reason on one line, for a value inside a sentence or a caption.

A row with a missing value is incomplete: on paper its tick box is crossed out, and the sheet and the title block say "Incomplete".

You provide the missing thing's word, the reason, and the fixing action if there is one.

- Do name what is missing: "No material", "Not chosen", "Not set".
- Don't mark a value that is allowed to be empty. "Not entered" for a rough size is plain `ink-muted` text, not a status.
- Don't use the danger paint. Missing is unfinished, not wrong.
