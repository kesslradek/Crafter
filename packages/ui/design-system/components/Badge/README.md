# Badge

Shows the state of a placeholder, check, note or revision. A badge is always a word, with an icon for every state except neutral, where the icon may be left out, as the Statuses table in the brand book allows; its paint only reinforces them:

- **Open**: dashed `accent-text` outline, no fill. Something is still undecided.
- **Reserved**: solid `accent-text` outline on `accent-soft`. Space is held; the real item is not chosen.
- **Resolved, passed, released**: `good-soft` ground with a `good` icon.
- **Failed, clash**: a solid `danger` fill with `on-danger` text. It is the only solid badge, so it stands out by weight as well as colour.
- **Neutral**: `surface-sunken`, for labels such as "Cut to fit" or "Draft".

You provide the status and its word.

- Do keep the word to one or two words and reuse the same word for the same state everywhere.
- Don't show a status as a coloured dot alone.
- Don't use the solid danger badge for anything that is merely unfinished.
