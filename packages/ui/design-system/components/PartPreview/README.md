# PartPreview

The selected part on its own, in a small viewer at the top of the part panel. It turns separately from the model and has the same two tools: Reset preview and Fit part. It is a `figure` (`cr-preview`) on `surface` inside a `line` edge with `radius-md`, at least `height-preview` tall; the tools sit at the top right (`cr-preview-tools`) and a caption at the bottom left (`cr-preview-foot`).

The part is drawn in `part` with `part-edge` edges. While the grain is being chosen, the preview shows the part's three measured sizes, the chosen one in `accent`. A part whose geometry is missing shows a sentence instead of a drawing.

You provide the drawing, an `aria-label` that names the part, and the caption.

- Do say in the caption that the preview turns on its own.
- Don't draw the part in `part-selected` here. It is alone, so nothing needs to stand out from anything else.
- Don't leave the frame empty when there is no geometry. Say why.
