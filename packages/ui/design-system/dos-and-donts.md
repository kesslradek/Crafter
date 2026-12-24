# Dos and don'ts

The six rules that matter most are shown right and wrong in the DosAndDonts component. This is the full list.

## Colour

| Do | Don't |
| --- | --- |
| Use `accent` for marks that are on or selected: a toggle track, a tick, a tab underline. | Set text on an `accent` fill. It is 3.3:1. |
| Show a selected, labelled item as `accent-soft` with an `accent-text` border and `ink` text. | Make a button copper. Buttons are `ink`, `surface-raised` or `danger`. |
| Draw copper marks in `accent-text` on `surface-sunken`, `sand` and soft tints. | Place `accent` on `surface-sunken` or `accent-soft`. It drops below 3:1. |
| Edge every control in `line-strong`. | Use `line` or `taupe` as a control's only border. |
| Keep `danger` for what is wrong, unsafe or destructive. | Use `danger` for emphasis, or for anything that is only unfinished. |
| Use layer colours for linework and swatches. | Use a layer colour for a status, a button or text. |

## Type and figures

| Do | Don't |
| --- | --- |
| Set every dimension in `dimension` with its unit: "1400 × 140 × 22 mm". | Write "1400x140x22", "1.4 m" or "about 1400". |
| Use `dimension-lg` where figures are read at arm's length. | Shrink figures below 15px to fit a table. Scroll the table. |
| Set part IDs and revisions in `code`: "P-03 · rev C". | Set IDs in the sans face, where 0 and O look alike. |
| Use weights 400, 500 and 600. | Use italics, underlines for emphasis, or text in capitals outside `overline`. |

## Controls

| Do | Don't |
| --- | --- |
| Keep one primary button per view. | Put two `ink` buttons side by side. |
| Use a toggle for a view setting that applies at once. | Use a toggle in a form that needs saving. |
| Type dimensions of the piece into a dimension field. | Set a dimension of the piece with a slider. |
| Use a segmented control for views of one subject, and tabs for different subjects. | Nest tabs, or use more than four segments. |
| Make every control `control-touch` tall in the workshop and phone views. | Rely on hover or tooltips where the screen is touched. |
| Show the focus ring on every control. | Remove the outline without replacing it with `focus-ring`. |
| Show a disabled control in `surface-sunken` with `ink-muted` text. | Fade a control with opacity. |

## Statuses, layers and icons

| Do | Don't |
| --- | --- |
| Show a status as an icon and a word. | Show a status as a coloured dot. |
| Make failures the only solid badges. | Give "passed" and "failed" the same weight in different colours. |
| Show a layer as swatch, icon and name. | Identify a layer by colour alone. |
| Keep the safety layer visible in every view and on every sheet. | Offer any control that hides a warning. |
| Pair icons with words; give toolbar icons a tooltip. | Use an icon alone for delete, release or other changes to the plan. |
| Use one icon for one meaning. | Use emoji, filled icons or icons from another set. |

## Layout and depth

| Do | Don't |
| --- | --- |
| Space with `space-1` to `space-7`. | Use values off the 4px scale. |
| Divide regions with a `line` hairline or a change of ground. | Put shadows on cards, panels or buttons. |
| Keep corners at `radius-sm`, `radius-md` and `radius-lg`. | Round panels or buttons into pills. |
| Keep the 3D viewer flat: `part`, `part-dim`, `part-selected`, `part-edge`. | Add gradients, reflections or wood textures to the model. |

## Wording

| Do | Don't |
| --- | --- |
| Use sentence case and start buttons with a verb. | Use title case, or "OK" and "Submit". |
| Name the thing in an error: "P-03 is already used." | Write "Invalid value" or "Something went wrong". |
| Use the plan's own words: part, joint, step, check, placeholder. | Rename them: "component", "task", "todo". |
