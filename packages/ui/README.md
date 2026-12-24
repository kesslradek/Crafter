# @crafter/ui

The component package: how it uses the design-system snapshot, what it contains, and the tests that hold it to the snapshot. Last true on 24 December 2026 (roadmap task DT.4).

`design-system/` is a snapshot of a master kept elsewhere. It is replaced as a whole and never edited by hand; `design-system/SNAPSHOT.md` gives the exact procedure. Only `scripts/generate.ts --snapshot`, run as a step of that procedure, writes to it (its two derived files).

## What exists

| Path | What it is |
| --- | --- |
| `src/Icon.tsx` | `Icon` (an inline `<svg>` at 16, 20 or 24, the twin of `Crafter.icon(name, size)`) and `IconSlot` (the `<i class="cr-icon" data-icon>` element of the previews, already filled) |
| `src/Button.tsx` | `Button`: variants `primary`, `secondary`, `quiet`, `danger`; `touch`; one leading `icon`; `disabled`; `type` (default `button`); `onClick` |
| `src/Badge.tsx` | `Badge`: statuses `open`, `reserved`, `good`, `danger`, `neutral`, each limited by type to its own icons |
| `src/specimens.ts` | Sample props: the previews' rows and every Button combination. Shared by the tests and the test page in `apps/web`, so the page shows what the tests compared |
| `src/styles.css` | The one stylesheet an app imports: the snapshot's `tokens.css` and `components/bundle.css` as they are |
| `src/generated/` | Generated; never edit. `icons.tsx` from `design-system/assets/Icons/` |
| `scripts/` | The generators and the test tooling. Run by Node directly; not client code |

Components take data and callbacks; they do not fetch. No file, database or bridge access in `src/` outside tests; `pnpm lint` enforces this (`eslint.config.js`, guidelines sections 8 and 9).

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
- **Icons.** The test requires `generated/icons.tsx` to equal the generator's output for the current folder, and every `Icon` at 16, 20 and 24 to be the same markup as `Crafter.icon(name, size)` from the snapshot's `bundle.js`. Generation refuses an SVG whose root element differs from the one all 50 share, or that uses a colour other than `espresso`. An unknown icon name is a type error.

## "Same markup" as a preview

The previews leave icons empty (`<i class="cr-icon" data-icon="export">`) and fill them at run time with `Crafter.mount()`. React renders the SVG inline. So the comparison is made against the preview as the browser shows it once that script has run:

1. Take each element that is a direct child of a `.cr-stage` element in the preview, in document order.
2. Fill it the way `Crafter.mount()` does: each `[data-icon]` element with no children gets the markup `Crafter.icon(name)` returns. `bundle.js` is run in an isolated context for this, so the reference is the snapshot's real script, not a copy of it.
3. Add `type="button"` to every `<button>` that has no `type`. This is the one permitted difference: React's `Button` always states its type so that it never submits a form by accident. The previews omit it.
4. Parse that and React's `renderToStaticMarkup` output into element trees. They must be equal: the same tag names; the same attributes with the same values, in any order (a bare attribute such as `disabled` equals `disabled=""`); the same text, after decoding character references; the same children in the same order. Class strings must match exactly, including class order. Nothing else is ignored, including whitespace.

`src/preview.test.tsx` applies this to every Button and Badge in both previews. The parser is `scripts/markup.ts`; it is strict and throws on markup it does not understand. No DOM library is used.

Variants the READMEs describe but the preview does not show (quiet with an icon, danger at touch size, disabled at touch size and others) cannot be compared with a preview. A test checks each one's element, classes (`cr-btn`, the variant class, `cr-btn-touch`), `disabled`, `type`, icon and label instead. Whether they look right is for the test page.

## The literal-value check

`src/literals.test.ts` fails on a literal colour or pixel size in `packages/ui/src` and `apps/web/src` (guidelines 10.3). It scans `.ts`, `.tsx` and `.css` files, except test files. The snapshot is outside the scanned folders.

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
