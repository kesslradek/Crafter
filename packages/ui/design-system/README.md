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

Crafter has its own set of 49 line icons in `assets/Icons/`: a 24px grid, a 1.5px stroke (`icon-stroke`), round caps and joins, no fills. The asset files are single-ink in `espresso`. In the component bundle, `Crafter.icon(name)` returns the same drawing in `currentColor`, and `Crafter.mount()` fills every element that has a `data-icon` attribute.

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

Note kinds use `instruction`, `warning`, `question`, `decision` and `note` (for a remark).

## The 3D viewer

- Draw parts at rest in `part` with `part-edge` edges, on a `surface` ground.
- When a part is selected, fill it with `part-selected`, keep its edges in `part-edge`, and redraw every other part in `part-dim`.
- Draw a placeholder as a dashed `accent-text` box with no fill.
- Keep the viewer free of gradients, reflections and drop shadows. It is a drawing, not a render.

## Voice and wording

Write the way a careful maker labels a drawing: short, plain and exact.

- Use sentence case everywhere: "Release plan", "Cut to fit".
- Start button labels with a verb: "Export pack", "Mark step done".
- Write dimensions as figures, the × sign, a space and the unit: "1400 × 140 × 22 mm". Millimetres throughout.
- Name the thing in a message: "P-03 is already used", not "Invalid value".
- Call things by their names in the plan: design, revision, part, joint, step, check, build, issue, layer, placeholder, note.
- No exclamation marks, no emoji, no "please", and no "oops".
