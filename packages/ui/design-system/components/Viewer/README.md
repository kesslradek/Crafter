# Viewer

The frame the 3D model is drawn in, and the paints of the drawing. The frame (`cr-viewer`) is a `surface` ground inside a `line` edge with `radius-lg`, `height-viewer` tall at the desk. The existing toolbar of icon buttons sits at the top right (`cr-viewer-tools`), a notice may sit at the top left (`cr-viewer-note`), and the foot (`cr-viewer-foot`) carries a one-line hint at the left and "Clear selection" at the right once something is selected. The drawing itself (`cr-viewer-draw`) is at most `width-drawing` wide.

The drawing is flat: no gradients, reflections or shadows. Each state has one paint, as a token for the 3D renderer and as a class for drawings in SVG (`cr-vw`):

| In the drawing | Faces | Edges | When |
| --- | --- | --- | --- |
| Part at rest | `part` (`cr-vw-face`) | `part-edge` (`cr-vw-edge`) | Nothing selected |
| Selected part | `part-selected` (`cr-vw-face-sel`) | `part-edge` | The one part whose panel is open |
| Every other part | `part-dim` (`cr-vw-face-dim`) | `part-edge-dim` (`cr-vw-edge-dim`) | While a part is selected |
| Same shape as the selection | `part-match` (`cr-vw-face-match`) | `part-edge` | While its group is shown |
| Selected part hidden inside others | none | `part-selected` at `viewer-line-selected` (`cr-vw-through`), drawn through what hides it | When the selection is inside other parts |
| Placeholder | none | dashed `accent-text` (`cr-vw-placeholder`) | Always |
| Solid with no ID | none | dashed `accent-text` (`cr-vw-unlinked`) | Until it is given an ID |
| A thin part drawn as a line | `part`, `part-selected` or `part-dim` at `viewer-line` (`cr-vw-line`, `-sel`, `-dim`) | | Cables |

Dimension lines are `ink-muted` (`cr-vw-dimline`), or `accent` on the selection (`cr-vw-dimline-sel`); their figures are in `dimension-lg` (`cr-vw-dimtext`).

You provide the drawing, the tools (Reset view, Fit model), the hint and the selection.

- Do dim every other part as soon as one is selected, and keep their edges in `part-edge-dim`.
- Do draw a selected part that is hidden inside others through them, in outline.
- Don't texture parts with wood grain or colour them by material or layer.
- Don't hide a placeholder or an unlinked solid to tidy the view.
