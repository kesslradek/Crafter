Crafter is a single-user tool for designing wooden lighting and turning each design into a plan complete enough to build from. Its interface should feel like a good workshop drawing: warm paper, dark ink, exact figures, and one copper mark showing where you are.

## Principles

1. **The plan is the subject.** Keep chrome quiet: `surface` grounds, `line` hairlines, and no shadow on anything that isn't floating.
2. **Exact, never approximate.** Every dimension is a figure with a unit, set in `dimension`.
3. **One mark for "live".** `accent` shows what is on or selected. Nothing else is copper.
4. **A state is a shape and a word, then a colour.** Show every status as an icon and a label; colour only confirms it.
5. **Readable at arm's length.** In the workshop and on the phone, make controls `control-touch` tall and set figures in `dimension-lg`.

## Colour

The palette is six colours: `paper`, `sand`, `taupe`, `olive`, `copper` and `espresso`. They are kept exactly as given. The other colours are added: lighter and darker steps of those six, plus `brick`, `walnut`, `slate` and `stone`, which the palette had no colour for.

Build with the role tokens, not the palette names:

| Role | Token | Use it for |
| --- | --- | --- |
| Ground | `surface`, `surface-raised`, `surface-sunken` | Page, panels and inputs, wells and hover fills |
| Ink | `ink`, `ink-muted`, `ink-inverse` | Text and icons, secondary text, text on an ink fill |
| Edges | `line`, `line-strong` | Decorative hairlines, borders of controls |
| Live | `accent`, `accent-text`, `accent-soft` | On and selected marks, copper text, selected grounds |
| Settled | `good`, `good-soft` | Resolved, passed, released |
| Wrong | `danger`, `danger-soft`, `on-danger` | Failed, clashing, unsafe, destructive |

- Set text in `ink` or `ink-muted`. Use `accent-text` for links and `danger` for error text, on `surface` or `surface-raised` only.
- Use `accent` as a fill or a mark on `surface` and `surface-raised` only. It is 3.3:1 there, which is enough for a mark and not enough for text.
- Never set text on an `accent` fill. To show that something with a label is selected, give it an `accent-soft` ground, an `accent-text` border and `ink` text.
- On `surface-sunken`, `sand` and every soft tint, draw copper marks in `accent-text`.
- Give every control an edge in `line-strong`. `line` is for dividing regions and must never be the only boundary of something that can be clicked.
- Make the primary button `ink`. Copper is for state, not for actions.
- Paint failures as a solid `danger` fill with `on-danger` text. Paint every other status as a soft tint with `ink` text. The difference in weight is what separates "failed" from "passed" for someone who cannot tell olive from brick.

There is one theme, Light. There is no dark theme yet.

## Type

Two families, both IBM Plex: `font-sans` (IBM Plex Sans) for words and `font-mono` (IBM Plex Mono) for figures. The font files are in `fonts/` and cover Czech and other Latin-script diacritics.

- Set the design's name in `display`, once per view. Use `title` for panels and `heading` for groups.
- Set running text in `body`, control labels in `label`, and help text in `caption`.
- Set every dimension, quantity, tolerance and angle in `dimension`, and every part ID and revision code in `code`.
- In the workshop view and on the check sheet, set dimensions in `dimension-lg`.
- Use weights 400, 500 and 600 only. Do not use italics; there is no italic file.
- Use `overline` in capitals for small section markers. Nothing else is set in capitals.

## Space, shape and depth

- Space everything on the 4px scale, `space-1` to `space-7`. Put `space-4` between controls in a row and `space-5` between groups.
- Keep corners tight, like milled stock: `radius-sm` for small marks, `radius-md` for controls, `radius-lg` for panels. Use `radius-full` only for toggles, slider tracks and chips.
- Separate regions with a `line` hairline or a change of ground, not with a shadow. Only things that float above the plan (menus, popovers, tooltips) take `shadow-float`.
- Size controls with `control-md` at the desk and `control-touch` in the workshop and phone views. Use `control-sm` only for chips.

## States

- **Hover:** fill with `surface-sunken`; darken an input's border to `ink-muted`.
- **Focus:** show `focus-ring` on every control reached by keyboard: a 2px gap in `paper`, then a solid 2px ring in `focus`. Never remove it.
- **On or selected:** `accent` for marks with no text; `accent-soft` with an `accent-text` border for anything with a label.
- **Disabled:** `surface-sunken` ground, `ink-muted` text, `line` edge. Do not lower opacity.
- **Invalid:** a 2px `danger` edge, and a message in `danger` with the `warning` icon that says what is wrong.
- **Motion:** the toggle thumb slides in 120ms. Nothing else moves, and nothing moves when the system asks for reduced motion.

## Iconography

Crafter has its own set of 50 line icons in `assets/Icons/`: a 24px grid, a 1.5px stroke (`icon-stroke`), round caps and joins, no fills. The asset files are single-ink in `espresso`. In the component bundle, `Crafter.icon(name)` returns the same drawing in `currentColor`, and `Crafter.mount()` fills every element that has a `data-icon` attribute.

- Show icons at 16, 20 (`icon-md`) or 24px, in `ink`. Colour an icon only when it carries a status.
- Pair an icon with a word. An icon may stand alone only in a toolbar, with a tooltip.
- Use one icon per meaning, as listed in `assets/Icons/README.md`. `placeholder` always means "needed, not yet decided"; `warning` always means safety.
- Do not use emoji, filled icons or icons from another set.

Crafter has no logo. Set the name "Crafter" in `font-sans` at weight 600.

## Wood

Crafter knows 18 woods by name. Their properties and uses are in the "Wood types" section, and each has two pictures:

- A **pictogram** in `assets/Wood/` (`Crafter.icon('wood-oak')`): the acorn for oak, the cone for spruce, the olive for olive wood. It is drawn like every other icon and stays in `ink`.
- A **grain swatch** in `assets/Grain/` (`Crafter.grain('oak')`): a 48 × 24 drawing of a typical long cut, in the wood's own colours.

Show a wood as its pictogram and its name. Add the swatch where materials are being chosen or compared. Do not use the swatch colours anywhere else, and do not texture parts in the 3D viewer.

## Layers

Each trade's layer has a colour, an icon and a name. Always show all three.

| Layer | Colour | Icon |
| --- | --- | --- |
| Shared base | `layer-base` | `layer-base` |
| Wood | `layer-wood` | `layer-wood` |
| Electrical | `layer-electrical` | `layer-electrical` |
| Stone and metal | `layer-stone` | `layer-stone` |
| Finish | `layer-finish` | `layer-finish` |
| Safety | `layer-safety` | `warning` |

- Use layer colours for linework in drawings and for the swatch in a layer chip. Do not use them for buttons, statuses or text.
- Never offer a control that hides the safety layer.

## Statuses

Use the same shape, word and paint for the same state everywhere.

| State | Icon | Paint |
| --- | --- | --- |
| Open | `status-open` (dashed ring) | Dashed `accent-text` outline, no fill |
| Reserved | `status-reserved` (ring and dot) | `accent-soft` ground, `accent-text` outline |
| Resolved, passed, released | `status-resolved`, `check`, `lock` | `good-soft` ground, `good` icon |
| Failed, clash, safety warning | `status-fail`, `warning` | Solid `danger`, `on-danger` text |
| Draft, remark, not started | none, or `unlock` | `surface-sunken` ground |
| Unchanged, after an import | `check` | `good-soft` ground, `good` icon |
| Geometry changed | `revision` | `surface-sunken` ground. An accepted exception: the one neutral status with an icon other than `unlock`, so that it still has a shape |
| Not linked: a solid with no ID | `status-open` | Dashed `accent-text` outline, no fill |
| Geometry missing: an ID with no object | `status-reserved` | `accent-soft` ground, `accent-text` outline |
| Import stopped, Import failed | `status-fail` | Solid `danger`, `on-danger` text |

Note kinds use `instruction`, `warning`, `question`, `decision` and `note` (for a remark).

## The 3D viewer

- Draw parts at rest in `part` with `part-edge` edges, on a `surface` ground.
- When a part is selected, fill it with `part-selected`, keep its edges in `part-edge`, and redraw every other part in `part-dim`.
- Draw a placeholder as a dashed `accent-text` box with no fill.
- Keep the viewer free of gradients, reflections and drop shadows. It is a drawing, not a render.
- Draw the edges of the dimmed parts in `part-edge-dim`, so they stay quieter than the selection.
- While the selected part's group of identical parts is shown, draw the other members in `part-match`, the at-rest paint, which stands out because everything else is in `part-dim`.
- Draw a selected part that is hidden inside others, such as the LED strip in its profiles, through them in outline: `part-selected` at `viewer-line-selected`.
- Draw a solid with no ID as a dashed `accent-text` outline of its shape, like the Not linked status, until it is given an ID or removed from the model.

## Screens

Every screen of a design sits in the shell: the app bar, the design bar with the design's name, code, revision and the model's state, and three destinations, Model, Reconcile and Cut list, written as links with `aria-current` (the Shell component).

- Lay out rows of records in a table, and one record's fields in a property list inside a panel. Give a cell `cr-t-dimension` for figures and `cr-t-code` for IDs; it keeps that style.
- Head a group of results with a section header: a heading, the status as a badge, a count in `code`, then its actions. Collapse only a group that needs nothing, such as unchanged parts.
- Say what happened and what to do next in a notice: quiet or raised for information, good for a settled result, open for something to do outside Crafter, danger for a failure. Keep `warning` out of notices; it means safety.
- Ask for a decision in a dialog over the `scrim`. It is the one panel that takes `shadow-float`. Confirm a write with the ink primary and a deletion with danger.
- Fill an empty view with an empty state that names what is missing and offers the one action that fixes it, as the view's primary button.
- Choose a material in the material picker. It is the one place a wood's grain swatch sits beside its pictogram and name.
- Mark a size that does not come from the part's own box with a source marker: from a parameter, or typed. Show a value a row needs and lacks as a missing value, the Open state named by what is missing.
- Size regions with the `width-*` and `height-*` tokens. There are no breakpoints: columns wrap where their flex bases (`width-main` and `width-side`, `width-list` and `width-panel`) no longer fit side by side.
- Draw edges and rules with `border-thin`. `border-mark`, `border-heavy` and `border-frame` are for marks and for paper.
- Use `space-tight` only between the stacked lines of one value and inside a title block.
- Show icons at `icon-sm`, `icon-md` or `icon-lg`. `icon-xs` is only for the icon inside a badge, help or error text, or a source marker.

`components/bundle.css` carries every type style in `tokens.json` twice: as custom properties, `--type-<name>` (a `font` shorthand) and `--type-<name>-tracking`, and as a class, `cr-t-<name>`. Put the class on an element, or write `font: var(--type-label)` in a component's own style. The classes are declared last, so a class given to a table cell or a link keeps its style.

## Print

A printed sheet is a drawing for the workshop, not a screen on paper.

- Print on A4 landscape, `print-margin` inside the edge. On screen, show a sheet on `print-ground`, the white of the paper.
- Draw with borders and strokes only. Put no fills, tints or grounds on paper: browsers leave backgrounds out when printing, and an office printer may print in grey. Set text in `ink` or `ink-muted`, both above 4.5:1 on white.
- Use the paper forms of states, never colour: a dashed `ink` box round a missing value (`border-mark`), and a crossed-out tick box for a row that is incomplete.
- Set dimensions and quantities in the large size, `dimension-lg`. Set codes in `code-md` in the rows and the head, and in `code-lg` in the title block. Everything else uses the screen styles: `title` for the document, `body`, `label`, `caption`, and `display` for the word Draft.
- Show one visible header row per sheet. The first table carries it; each table after it, one per material, repeats it for screen readers only.
- Put the legend at the bottom left of every sheet and the title block at the bottom right. Name in the legend the import the sizes come from, with its date and time; write the issue date in the title block as ISO 8601 with the time.
- While the revision is not released, say "Draft" twice: in a frame at the top right of the sheet (the draft mark, `border-frame`) and again in the title block, so either half of a torn sheet says it.
- An incomplete list may be printed. Cross out the tick box of each incomplete row, box what is missing, and say "Incomplete", with how many rows on which sheets, in the draft mark and in the title block.

## Voice and wording

Write the way a careful maker labels a drawing: short, plain and exact.

- Use sentence case everywhere: "Release plan", "Cut to fit".
- Start button labels with a verb: "Export pack", "Mark step done".
- Write dimensions as figures, the × sign, a space and the unit: "1400 × 140 × 22 mm". Millimetres throughout.
- Name the thing in a message: "P-03 is already used", not "Invalid value".
- Call things by their names in the plan: design, revision, part, joint, step, check, build, issue, layer, placeholder, note.
- No exclamation marks, no emoji, no "please", and no "oops".
