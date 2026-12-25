# @crafter/ui

The component package: how it uses the design-system snapshot, what it contains, and the tests that hold it to the snapshot. Last true on 24 December 2026 (roadmap task DT.4).

`design-system/` is a snapshot of a master kept elsewhere. It is replaced as a whole and never edited by hand; `design-system/SNAPSHOT.md` gives the exact procedure. Only `scripts/generate.ts --snapshot`, run as a step of that procedure, writes to it (its two derived files).

## What exists

| Path | What it is |
| --- | --- |
| `src/<Name>.tsx` | One file per design-system component folder; the components are listed below |
| `src/Text.tsx` | `Text` (any element in one type style, `cr-t-<style>`, optionally `cr-muted`), `ValueStack` (`cr-val`), `Grow` (`cr-grow`), `cx`, and `typeStyles`, the thirteen styles of `tokens.json` (a test pins the list) |
| `src/previews.tsx`, `src/previews-b.tsx` | The React twin of each ported preview, row by row (`allPreviews`: `controlPreviews`, `viewerPreviews`, `paperPreviews`), and `notPortedReasons` for every component folder that has no twin. Shared by the markup test, the test page in `apps/web` and the browser test, so all three see the same specimens. Exported as `@crafter/ui/previews` |
| `src/specimens.ts` | Button and Badge sample props: their previews' rows and every Button combination |
| `src/styles.css` | The one stylesheet an app imports: the snapshot's `tokens.css` and `components/bundle.css` as they are |
| `src/generated/` | Generated; never edit. `icons.tsx` from `design-system/assets/Icons/`, `woods.tsx` (the wood pictograms) from `assets/Wood/`, `grains.tsx` (the grain swatches) from `assets/Grain/`, `marks.tsx` from `Crafter.marks` in `components/bundle.js` (marks have no asset files) |
| `scripts/` | The generators and the test tooling (`compare.ts` is the "same markup" rule). Run by Node directly; not client code |

Components take data and callbacks; they do not fetch. No file, database or bridge access in `src/` outside tests; `pnpm lint` enforces this (`eslint.config.js`, guidelines sections 8 and 9). Every control is a real `<button>`, `<a>` or `<input>` with its label; an unknown icon name and the combinations the READMEs forbid are type errors (`src/components.test.tsx`).

### Components

The general controls (roadmap V1.7 to V1.10), each proven against its preview:

| File | Exports | Props, in outline |
| --- | --- | --- |
| `Icon.tsx` | `Icon`, `IconSlot`, `WoodSlot` | `Icon { name, size: 16 \| 20 \| 24 }`; `IconSlot { name, size?: 'sm' \| 'lg' }`; `WoodSlot { wood }` (the `wood-<species>` pictogram) |
| `Button.tsx` | `Button` | `{ variant: primary \| secondary \| quiet \| danger, label, icon?, touch?, disabled?, type?, onClick? }` |
| `Badge.tsx` | `Badge` | `{ status: open \| reserved \| good \| danger \| neutral, label, icon }`, each status limited to its own icons; neutral may leave it out, or carry `unlock` or `revision` |
| `Checkbox.tsx` | `Checkbox` | `{ label, labelHidden?, checked, mixed?, disabled?, onChange(checked) }` |
| `Radio.tsx` | `Radio`, `RadioGroup` | `Radio { label, labelHidden?, name, checked, disabled?, onSelect }`; `RadioGroup { legend, name, options: { value, label, disabled? }[], value, onChange(value) }` |
| `TextField.tsx` | `TextField`, `DimensionField` | `{ label, value, onChange(value), disabled?, width?, help? \| error?, placeholder?, type?: text \| search }`; `DimensionField` the same with `unit: mm \| ° \| % \| kg` and no placeholder |
| `Select.tsx` | `Select` | `{ label, options: { value, label }[], value, onChange(value), disabled? }` |
| `Tabs.tsx` | `Tabs`, `LinkTabs` | `Tabs { label, tabs: { id, label, count? }[], selected, onSelect(id) }` (buttons, `aria-selected`); `LinkTabs { tabs: { label, href, current?, count?, countLabel? }[], onNavigate?(href) }` (links, `aria-current="page"`) |
| `IconButton.tsx` | `IconButton`, `Toolbar`, `ToolbarSeparator` | `IconButton { icon, label, pressed?, disabled?, touch?, onClick? }`; `Toolbar { label, children }` |
| `Tooltip.tsx` | `Tooltip` | `{ label, shortcut?, id? }`: the face only (see "Not ported") |
| `SegmentedControl.tsx` | `SegmentedControl` | `{ label, name, segments: two or more { value, label, icon? }, value, onChange(value) }` |
| `Link.tsx` | `Link` | `{ label, size?: body \| caption }` and either `href` (an `<a>`) or `onClick` (a `<button>`) |
| `Labels.tsx` | `LayerLabel`, `LayerSwatch`, `MaterialLabel`, `layerIcon` | `LayerLabel { layer: base \| wood \| electrical \| stone \| finish \| safety, name }`; `MaterialLabel { wood, children }` |
| `Table.tsx` | `TableWrap`, `Table`, `TableHead`, `TableRow`, `Cell`, `RowButton`, `CellStack`, `CellRow`, `CellActions`, `WasValue`, `TableScroll`, `TableGroupHead` | `Table { compact?, fixed?, children }`; `TableHead { hidden? }`; `TableRow { state?: selected \| hover, muted? }`; `Cell { kind?: code \| dimension \| plain, numeric?, header?: col \| row, widthPercent? }`; `RowButton { label, selected, onSelect }`; `WasValue { value, was }`; `TableScroll { label, height, width? }`; `TableGroupHead { count, children, actions? }`. Checkbox and radio columns are `Checkbox`/`Radio` with `labelHidden` |
| `Panel.tsx` | `Panel`, `PanelHead`, `PanelGroup`, `PanelFoot`, `Section`, `SectionHead`, `SectionDescription` | `Panel { flex?, children }`; `PanelHead { code, name, closeLabel, onClose }`; `PanelGroup { title, caption?, action?: ButtonProps }`; `PanelFoot { cancel: { label, onClick }, confirm: ButtonProps without variant }`; `SectionHead { title, badge?, count?, disclosure?: { expanded, onToggle }, actions?: ButtonProps[] }` |
| `PropertyList.tsx` | `PropertyList`, `ValueRow` | `PropertyList { items: { term, kind: code \| dimension \| missing \| plain, value }[] }`; `ValueRow { children }` |
| `Notice.tsx` | `Notice` | `{ tone: raised \| quiet \| good \| open, icon? (never warning) }` or `{ tone: danger, badge }`, with `title`, `children` (the sentence), `actions?` (one or two), `role?` |
| `Dialog.tsx` | `Dialog` | `{ id, title, children, details?, cancel: { label }, confirm: { variant: primary \| danger, label, icon?, disabled?, onClick }, closeLabel, onClose, contained? }`. `children` is the one sentence `aria-describedby` names, in a `<p>`; `details` is block content after it inside `cr-dialog-body` (a table of what is written, a choice, steps, a notice, a short form's fields); without it the markup is the preview's. Focus starts on its first control and is trapped; Escape, Cancel and the close button call `onClose`; focus returns to the opener on close |
| `Shell.tsx` | `Shell`, `AppBar`, `DesignBar`, `Destinations` | `Shell { appBar, designBar?, destinations? }`; `AppBar { homeHref, crumbs: { label, href }[], current }`; `DesignBar { name, code, revision, revisionBadge, model: { badge, time, action } }`; `Destinations { label, tabs: LinkTab[], onNavigate? }` |
| `EmptyState.tsx` | `EmptyState` | `{ icon, title, body, action: { label, icon?, onClick }, help?: { label, href }, level? }` |
| `FileField.tsx` | `FileField`, `ErrorLine` | `{ label, hint, buttonLabel, onChoose }` and one of: `emptyText`; `file: { name, description }`; `file: { name }` with `error` |

The specialised ones: the viewer and the part panel, and paper (roadmap V1.8 to V1.10):

| File | Exports | Props, in outline |
| --- | --- | --- |
| `Mark.tsx` | `Mark`, `MarkSlot`, `GrainSwatch` | `Mark { name: grain-along \| grain-across \| tick \| tick-crossed, label? }` (twin of `Crafter.mark`); `MarkSlot { className, name, label? }` (the `data-mark` element, filled); `GrainSwatch { wood, width? }` (twin of `Crafter.grain`) |
| `Viewer.tsx` | `ViewerFrame`, `viewerPaints`, `paintClass`, `viewerTokens`, `readViewerColours` | `ViewerFrame { children (the drawing or the app's canvas), onReset, onFit, tools?, note?, status?, hint, onClearSelection?, height? }`; `paintClass(paint)` gives `cr-vw-<paint>` for an SVG drawing; `viewerTokens` names the token of each state (rest, selected, dim, match, through, outline, dimension lines, line widths); `readViewerColours(read)` reads them from the page at run time, throwing on a missing token, for the 3D renderer |
| `PartPreview.tsx` | `PartPreview` | `{ label, children, onReset, onFit, caption }` or `{ missing: { title, reason } }` |
| `MaterialPicker.tsx` | `MaterialPicker`, `MaterialPopover`, `PickerSwatch` | `MaterialPicker { label, value?: { wood, name, facts }, ids: { label, value }, open, onToggle, onOpenChange, popover }`; `MaterialPopover { search: { label, placeholder, value, onChange }, legend, name, options, value, onChange, onClose, inFlow?, looks? }`. Options are real radio inputs (arrow keys move the choice); Escape closes the popover and focus returns to the button |
| `GrainMark.tsx` | `GrainMark` | `{ direction: along \| across, figure, label, stacked? }`, or `{ direction, legend: true }` for a sheet's legend |
| `SourceMark.tsx` | `SourceMark` | `{ source: 'parameter', parameter }` or `{ source: 'typed' }`; the words are the README's |
| `MissingValue.tsx` | `MissingValue`, `PaperMissingValue` | `MissingValue { word, reason, fix?: { label, onClick } }`; `PaperMissingValue { word, reason }` or `{ word, inline: true }` |
| `Sheet.tsx` | `Sheet`, `SheetHead` | `Sheet { head, facts?, children (the paper tables), legend, titleBlock }`; `SheetHead { document, design, code, revision, sheet, draft? (the draft mark's sentence) }` |
| `TitleBlock.tsx` | `TitleBlock` | The ten fields as props, so their order cannot change: `design, code, revision, sheet, document, status: { draft: true, incomplete } \| { draft: false, word }, issued, author, units, tolerance` |
| `DraftMark.tsx` | `DraftMark` | `{ children: the sentence }` |
| `TickBox.tsx` | `TickBox` | `{ crossed?, label? }` (no label only in a legend) |
| `WritingLine.tsx` | `WritingLines` | `{ count: 1 \| 2 \| 3 }` |
| `Legend.tsx` | `Legend` | `{ marks: { tick, crossed, grain }, modelFile, importedAt }`; the sentences are the preview's. `importedAt` is text or an element (the printed cut list passes the time in a span that does not break at its hyphens); the markup is the same for text |
| `PaperTable.tsx` | `PaperTableHeader`, `PaperTable` | `PaperTableHeader { columns }` (the sheet's one visible header row); `PaperTable { caption, columns: { label, widthPercent, numeric? }[], children (TableRows of Cells) }` |

## Styles and fonts

An app imports `@crafter/ui/styles.css` once at its entry. The snapshot's files are used in place, not copied: `tokens.css` loads IBM Plex from `design-system/fonts/` by relative `url()`, and Vite emits those files with the build. Nothing is fetched from outside at run time.

The type styles come from the snapshot: `bundle.css` ends with a `:root` block that gives each of the thirteen styles in `tokens.json` (`display` to `code-lg`) two properties, and one class per style:

```css
font: var(--type-title);
letter-spacing: var(--type-title-tracking);
/* or */
<h1 class="cr-t-title">
```

Prefer the `cr-t-<name>` class in markup; use the two properties in a stylesheet. `cr-t-overline` also sets upper case, and `cr-t-dimension` and `cr-t-dimension-lg` set tabular figures. The master writes that block by hand, so a test (and `generate.ts --check`) requires it to equal what `scripts/tokens.ts` derives from `tokens.json`, byte for byte.

## Regenerating

After the snapshot is replaced:

```
node packages/ui/scripts/generate.ts --snapshot  # writes the snapshot's tokens.css and assets/Icons/order.json
pnpm --filter @crafter/ui generate               # rewrites src/generated/
node packages/ui/scripts/generate.ts --check     # writes nothing; exit 1 if anything is stale
```

Every run checks that the snapshot agrees with itself: `tokens.css` is what `tokens.json` gives, `order.json` is `design-system.json`'s icon order, and `bundle.css`'s type block is `tokens.json`'s. If not, and `--snapshot` has been run, the master disagrees with itself: report it there; do not edit the snapshot.

What the tests pin:

- **Tokens.** `scripts/tokens.ts` turns `tokens.json` into `tokens.css` and into the type block. The tests require byte-for-byte equality with the snapshot's `tokens.css` and with the `:root` block of `--type-` properties in `bundle.css`, with no normalisation, and a `cr-t-` class for every style.
- **Marks, grain swatches, wood pictograms.** `src/marks.test.tsx` requires each `Mark` (with and without a label) to equal `Crafter.mark(name, label)`, each `GrainSwatch` at 48 and 64 to equal `Crafter.grain(name, width)`, each grain drawing to equal its file, and each `WoodSlot` to equal the preview's `[data-icon=wood-…]` filled by `Crafter.icon`. The generated modules' freshness is checked with the others.
- **Icons.** The test requires `generated/icons.tsx` to equal the generator's output for the current folder, and every `Icon` at 16, 20 and 24 to be the same markup as `Crafter.icon(name, size)` from the snapshot's `bundle.js`. Generation refuses an SVG whose root element differs from the one all 50 share, or that uses a colour other than `espresso`. An unknown icon name is a type error.

## "Same markup" as a preview

The previews leave icons, grain swatches and marks empty (`<i class="cr-icon" data-icon="export">`) and fill them at run time with `Crafter.mount()`. React renders the SVG inline. So the comparison is made against the preview as the browser shows it once that script has run. `scripts/compare.ts` is the rule; `src/preview.test.tsx` applies it to every specimen in `src/previews.tsx`.

1. **The specimens.** In document order: each element child of a `.cr-stage`, and each element directly in `<body>` that is neither a stage nor a script (the Shell's `<header>`). A `<div>` with no attribute other than `style` is the preview's own scaffolding (a box that places or sizes what is in it, as round each Dialog); its element children are the specimens instead.
2. **Mount.** Fill each empty `[data-icon]`, `[data-grain]` and `[data-mark]` element with what `Crafter.icon(name)`, `Crafter.grain(name, width)` and `Crafter.mark(name, label)` return. `bundle.js` is run in an isolated context for this, so the reference is the snapshot's real script, not a copy of it.
3. **Compare.** Parse that and React's `renderToStaticMarkup` output into element trees. They must be equal: the same tag names; the same attributes with the same values, in any order (a bare attribute such as `disabled` equals `disabled=""`; attribute names are compared without case, as the HTML parser reads them, so React's `inputMode` equals `inputmode`); the same text, after decoding character references; the same children in the same order. Class strings must match exactly, including class order.

Nothing else is ignored, except these permitted differences, each applied as written and no wider:

1. **`type="button"`** is added to every preview `<button>` that has no `type`. React's controls always state it so that they never submit a form by accident.
2. **`style` attributes** are removed on both sides, except on `<col>` and `<th>`, where they carry a column's width and are compared. Elsewhere the previews use `style` to place or size a specimen on their page (`width:160px` on a field, `flex:2 1 420px` on a panel) or to fake a state (`box-shadow:var(--focus-ring)` for keyboard focus, `color:var(--ink)` for hover). The React specimens repeat the layout ones, written with tokens, so that the test page lays out alike.
3. **Source indentation:** a text node that is only white space and holds a line break is removed on both sides. React never writes one; the previews are indented.
4. **`selected` on the first `<option>`** is removed from React's output. React marks the chosen option; the preview leaves the first one chosen by default, which is the same state.
5. **`value=""` on an `<input>`** is removed from React's output. A controlled empty field writes it; the preview's empty field has none, which is the same value.

The parser is `scripts/markup.ts`; it is strict and throws on markup it does not understand. No DOM library is used. A test also requires every component folder in the snapshot to be either in `previews.tsx` or in its `notPortedReasons`.

Variants the READMEs describe but the preview does not show (quiet with an icon, danger at touch size, and others) cannot be compared with a preview. For Button a test checks each one's element, classes, `disabled`, `type`, icon and label instead; `src/components.test.tsx` checks the attributes behind other states (the mixed checkbox, `aria-pressed`, the dialog's labels). Whether they look right is for the test page.

**Computed styles.** `e2e/ui.spec.ts` compares, on `/dev/ui`, the computed colour, background, borders, radius, font, height and padding of every element of every specimen (not only its root) with its twin in the preview's own frame. On an element where the preview sets a property inline, that property is not compared (it is the preview's layout or a faked state); a border colour is not compared on a side where both borders are `none`.

## The literal-value check

`src/literals.test.ts` fails on a literal colour or pixel size in `packages/ui/src` and `apps/web/src` (guidelines 10.3). It scans `.ts`, `.tsx` and `.css` files, except test files and `src/generated/grains.tsx`: the grain swatches are pictures of each wood in its own colours, which have no tokens, and their own test pins them to the snapshot. The snapshot is outside the scanned folders. `src/previews.tsx` is scanned: its layout values are written with tokens.

The rule (`scripts/literals.ts`):

- **Hex colour:** `#` and 3, 4, 6 or 8 hex digits, with no letter, digit, `_`, `&` or `#` just before and no letter, digit, `_` or `-` just after. Skipped when it is the value of an `id`, `href`, `for`, `htmlFor` or `xlinkHref` attribute.
- **Pixel size:** a number directly followed by `px`, with no letter, digit, `_` or `.` before the number and no letter, digit, `_` or `-` after. `0px` and `-12px` count.
- **Colour function:** `rgb(`, `rgba(`, `hsl(`, `hsla(`, unless preceded by a letter, digit, `_` or `-`.

Comments are scanned too: name the token instead of quoting its value.

Known blind spots:

- **Numbers React turns into pixels.** `style={{ height: 12 }}` is not caught. The test page uses this once, for a measured height, not a designed one.
- **SVG size attributes.** `width={20}` on an `<svg>` is not caught. `Icon` sets its sizes this way, as `Crafter.icon` does.
- **Other units and colour forms.** `rem`, `em`, `pt`, `vw`, named colours (`red`), `oklch()`, `lab()` and `color()` are not caught.
- **Computed strings.** `` `${n}px` `` and `'#' + hex` are not caught.
- **False positives.** A CSS id selector made only of hex digits (`#add`) would be flagged. Rename it.

## Not ported, and not tested

- **Not ported:** Chip, Slider and Toggle (no V1 screen uses one); Cover, DosAndDonts and WoodTypes (pages of the brand book, not controls). `src/previews.tsx` lists each with its reason. The 3D canvas stays in `apps/web`, which reads its paints through `readViewerColours`.
- **Not in any preview, so not compared:** the viewer's `note` and `status`, extra tools and a frame without "Clear selection"; the title block's released status and its "Incomplete" caption (taken from the accepted cut-list design); a legend without some marks; a material label with no pictogram outside a paper caption; a group head with actions; a muted row; the material picker open inside its field (the preview shows the popover alone). The working picker and the dialog are exercised in the browser (`e2e/ui.spec.ts`).
- **Tooltip** is the face only. The snapshot gives no position or show-and-hide rule for it, so placing it beside its button on hover and focus is left to the screen.
- **Tabs** are each a Tab stop; arrow-key movement between them (the ARIA tabs pattern) is not wired.
- **Dialog** has no narrow form: the README's "give a short one a smaller `max-width`" has no class or token. Its behaviour (focus start, trap, Escape, return of focus) is tested in the browser only (`e2e/ui.spec.ts`), as this package has no DOM library.
- **LinkTabs** follow `href` unless `onNavigate` is given; client routing is the app's.
- Hover, focus and pressed looks are compared only where a preview draws them with a class (`cr-row-hover`); the rest is for a person on the test page.

## Extended for the model screens (V1.8, V1.9, and showing and hiding parts)

Each extension is an optional prop; without it the markup is the preview's, and the markup and computed-style tests are unchanged.

- **`DesignBar`**: `model.time` and `model.action` are optional (a design with no model, or one not imported, has neither; the H1 and H2 boards draw none); `details`, a quiet button after the revision's badge ("Edit design details…", D21).
- **`PanelHead`**: `status`, a badge and a caption under the name ("Unchanged at the last import", boards D to H5).
- **`Dialog`**: `details`, more body after the described sentence (a table of what is written, a choice, a short form's fields). The two branches of V1.7 to V1.10 each added this slot, as `extra` and as `details`; they were joined as `details`. `confirm.disabled`, while the write runs.
- **`EmptyState`**: `children`, more body before the actions (H1's second sentence, H2's model file); `secondary`, a quiet second action ("Replace file…").
- **`Radio` and `RadioGroup`**: `description`, a caption under the label in `cr-val` (the kinds, the grain's "Crafter's choice"); `figure`, the label in `dimension` ("473.4 mm"); `RadioGroup` `children`, after the options inside the fieldset (the consequence of the grain choice, the parameter select).
- **`MaterialPicker`**: the owner's own materials (D12) in a second group of the popover (`plain`), with no pictogram and no swatch; a chosen plain material shows its name alone in the button; `footer` after the options ("Add a material…").

- **`TableGroupHead`**: `actions`, after the count on one line in `cr-cell-row` (the model view's show or hide button for a whole layer, FR-38).
- **`TableRow`**: `muted`, `cr-muted` on the row, which its cells inherit: a part hidden from the drawing. The row also says so in words; a row button sets its own ink, so the model view mutes it in `app.css`.
- **`Select`**: `labelHidden`, the label for screen readers only (`cr-sr-only` instead of `cr-field-label`), for a select in a table cell under a column head that names it (the reconcile screen's layer per solid).
- **`ViewerFrame`**: `status`, a line in the foot before the hint (the model view's "16 parts are hidden, …" with "Show all parts"); the app gives it its own row of the foot.

None of these has a preview in the snapshot, so none is compared with one; they are proposed to the master.

## Where a preview and its README or the brand book disagree

- **Badge.** The brand book's Statuses table now allows `revision` on a neutral badge ("Geometry changed", the one accepted exception); the Panel preview uses it. `Badge`'s type allowed only `unlock`; it now allows both. Its markup is unchanged.
- **Shell.** Its preview's header is not inside a `.cr-stage`, unlike every other preview; the specimen rule takes elements directly in `<body>` for this.
- **Sheet head.** The DraftMark preview draws the sheet head as `<div class="cr-sheet-head">` with a `<p class="cr-t-title">`; the Sheet preview draws it as `<header class="cr-sheet-head">` with an `<h1>`. `SheetHead` follows the Sheet preview; the DraftMark specimen is written out by hand. Both previews give the head's `cr-val` an inline `gap:var(--space-1)` that no class provides; `SheetHead` sets the same inline.
- **PaperTable.** Its README says the first table on a sheet shows the header row; both its preview and the Sheet preview put the one visible header row in a table of its own (`aria-hidden`, a head only) and every material's table is quiet. The port follows the previews: `PaperTableHeader`, then `PaperTable`s.
- **MissingValue on paper.** The README sets the word in `body-strong`; the preview's inline form (`cr-missing-paper-inline`) sets it in `body` and has no reason. The port follows the preview.
- **PartPreview.** The no-geometry form is aligned to the start by an inline `justify-content:flex-start` in the preview, not by a class; `PartPreview` sets the same inline.
- **MaterialPicker.** The preview draws the popover in the flow with an inline `position:static`; `MaterialPopover`'s `inFlow` does the same, for specimens only.
- **Dialog.** The preview pads each contained scrim inline (`padding:var(--space-5)`), not by a class; `Dialog`'s `contained` form, which is for specimens only, applies the same padding so the dialog sits as in the preview.

## Gaps in the snapshot

Found while building this package. Each needs a change in the master, not here. Checked again against master version `1798138709-46a8`.

- `bundle.css` says every size is a token, but the styles of the original controls (Button to Tooltip) still set many in literal pixels: font sizes 11 to 15, the button icon at 18, badge and field-help icons at 14, badge height 22, tab height 40, segment height 30, and every 1px border. The new controls use tokens (`border-thin`, `icon-xs` and the others).
- The brand book allows icons at 16, 20 and 24 only; `bundle.css` draws them at 18 in buttons and 14 in badges. There is now a token for 14 (`icon-xs`) but none for 18.
- There is no token for a layout breakpoint.
- The `focus-ring` token repeats `paper` and `copper-deep` as literal hex values instead of referring to them.
- `bundle.css`'s type block is written by hand from `tokens.json`; it agrees today (the tests check it).

Resolved by this master: `tokens.json`'s type styles now reach the page (`bundle.css`); the Badge README now allows a neutral badge without an icon; links (`cr-link`, `cr-brand`, breadcrumbs) now have the focus ring; tokens exist for icon sizes 14, 16, 20, 24 and for border widths.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project ui`.
