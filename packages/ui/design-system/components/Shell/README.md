# Shell

The frame round every screen of a design. The **app bar** (`cr-appbar`) carries the name "Crafter" (`cr-brand`, in `heading`) and a breadcrumb (`cr-crumbs`) whose last item is the current page, marked `aria-current="page"`. The **design bar** (`cr-designbar`) carries the design's name in `display`, its code and revision in `code`, the revision's state as a badge, and at the right the model's state with "Import again" (`cr-modelstate`). The **destinations** (`cr-destinations`) are the existing Tabs written as links, because each is its own page: the current one has `aria-current="page"`, which paints it like a selected tab, `ink` at weight 600 with an `accent` line under it.

You provide the breadcrumb, the design's name, code and revision, the revision's badge, the model's badge and time, and the three destinations: Model, Reconcile with a `cr-count` of what is left to settle, Cut list.

- Do keep the design bar on every screen of a design, so the design and its revision are always in view.
- Do use links with `aria-current` for destinations, and buttons with `aria-selected` only for tabs inside one page.
- Don't add a fourth destination without a design for it.
- Don't put actions that change the plan in the app bar.
