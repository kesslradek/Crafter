# Design system snapshot

Copied on 24 December 2026 from the Crafter design system kept in Claude, master version `1798138709-46a8` (artifact slug `52592386-c773-4f73-bc62-bc588d026cf7`, private link: https://claude.ai/artifact/BAnXgZxeuuCXTF6YejbA2i). **That copy is the master.** If it changes, replace this folder by the procedure below; never edit these files by hand.

| Path | What it is |
| --- | --- |
| `README.md` | The brand book: principles, colour, type, states, iconography, layers, statuses, viewer, paper, voice. Read this first. |
| `dos-and-donts.md`, `wood-types.md` | Further sections |
| `tokens.json` | Every token with its usage note. The source. Now also widths, borders, print sizes, icon sizes 14, 16, 20 and 24, and the viewer's line widths |
| `tokens.css` | Derived from `tokens.json`: custom properties and `@font-face` rules. The master ships none; `packages/ui/scripts/generate.ts --snapshot` writes it. It holds no type styles |
| `design-system.json` | The master's manifest. Kept because it is the only record of the icons' display order (`assetGroups.Icons.order`), from which `assets/Icons/order.json` is derived. The previous snapshot left it out |
| `fonts/` | IBM Plex Sans and Mono as WOFF2, and `LICENSE.txt` (SIL Open Font License 1.1) |
| `components/bundle.css` | Reference styles, classes prefixed `cr-`. Ends with the type styles: a `:root` block of `--type-<name>` and `--type-<name>-tracking` properties, then one `cr-t-<name>` class per style |
| `components/bundle.js` | Reference script: `window.Crafter.icon(name, size)`, `Crafter.grain(name, width)`, `Crafter.mark(name, label)`, `Crafter.mount(root)` (fills `[data-icon]`, `[data-grain]` and `[data-mark]` elements); holds every icon, wood pictogram, grain swatch and mark drawing inline |
| `components/<Name>/preview.html` and `README.md` | One reference preview and its guidelines per control. 39 folders: the original 16 (`Badge`, `Button`, `Checkbox`, `Chip`, `Cover`, `DosAndDonts`, `IconButton`, `Radio`, `SegmentedControl`, `Select`, `Slider`, `Tabs`, `TextField`, `Toggle`, `Tooltip`, `WoodTypes`) and 23 new ones: `Dialog`, `DraftMark`, `EmptyState`, `FileField`, `GrainMark`, `Labels`, `Legend`, `Link`, `MaterialPicker`, `MissingValue`, `Notice`, `Panel`, `PaperTable`, `PartPreview`, `PropertyList`, `Sheet`, `Shell`, `SourceMark`, `Table`, `TickBox`, `TitleBlock`, `Viewer`, `WritingLine`. `Cover` has no README |
| `assets/Icons/` | 50 interface icons as SVG, 24 px grid, 1.5 px stroke (`model` is new); `order.json` gives the display order |
| `assets/Wood/` | 18 species pictograms, and `wood-types.json` with the properties table as data |
| `assets/Grain/` | 18 long-cut grain swatches |

## Using it in the app

- `packages/ui` exposes React components that produce the same markup and classes as the previews (`packages/ui/README.md`). The previews are the visual specification.
- Preview files expect `tokens.css`, the fonts, `bundle.css` and `bundle.js` to be loaded by the page that hosts them; they are not standalone.
- Seed the `material` table from `assets/Wood/wood-types.json`.
- Two colours, `taupe` and `copper`, fail text contrast on paper by design. Their usage notes in `tokens.json` restrict them to marks and borders on the stated grounds; use `taupe-deep` and `copper-deep` for text.
- Wood figures are typical reference values. Durability classes for oak, larch, pine, spruce, elm, cedar, robinia and teak were checked against published EN 350 listings; the rest, and all density and hardness values, come from general reference knowledge and were not checked.

## How to replace it

The folder is replaced as a whole: what the master no longer has goes, what it has gained arrives. This is the procedure used on 24 December 2026; repeat it exactly.

1. **Files.** With the claude.ai artifacts tools, `list_files` on the master. Every path under `project/` that is not marked `of_type` is a file of the snapshot (94 on this date). Read them with `read_file` and `paths` (at most 32 paths and 4 MiB a call; four calls here), which saves each file to disk byte for byte. Check each saved file's SHA-256 against the `sha256` that `list_files` gives; all 94 matched.
2. **Clear and copy.** Delete every file in this folder except the SVG files under `assets/` and this `SNAPSHOT.md`. Copy the saved files in, dropping the `project/` prefix.
3. **SVG assets.** Icons, wood pictograms and grain swatches are uploaded assets in the master, not files. Do not export them with `read_asset`: it returns a sanitised copy whose bytes differ from the upload. Keep the SVG files already here, add any new upload from its original file, and prove the set with `list_assets`: the SHA-256 of every SVG file here must be one of the assets' `source_sha256`, each used once, and the counts must agree. On this date the 85 existing files all matched, and the one new upload, `assets/Icons/model.svg`, matched its `source_sha256` (`5d7b7519…ae006`): 86 of 86. `list_assets` gives no file names, so the check is of the set, not of each name.
4. **Derived files.** `node packages/ui/scripts/generate.ts --snapshot` writes `tokens.css` (from `tokens.json`) and `assets/Icons/order.json` (from `design-system.json`). Then `pnpm --filter @crafter/ui generate` rewrites `packages/ui/src/generated/`.
5. **Check.** `node packages/ui/scripts/generate.ts --check` must pass: it fails if a derived file is stale, or if the type styles at the end of `bundle.css` differ from `tokens.json` (that is a fault in the master; report it there). Then `pnpm lint`, `pnpm typecheck` and `pnpm test`.
6. **Re-date this file** and name the master version.
