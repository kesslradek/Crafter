# Design system snapshot

Copied on 24 December 2026 from the Crafter design system kept in Claude (private link: https://claude.ai/artifact/BAnXgZxeuuCXTF6YejbA2i). **That copy is the master.** If it changes, replace this folder; do not edit these files by hand.

| Path | What it is |
| --- | --- |
| `README.md` | The brand book: principles, colour, type, states, iconography, layers, statuses, viewer, voice. Read this first. |
| `dos-and-donts.md`, `wood-types.md` | Further sections |
| `tokens.json` | Every token with its usage note. The source. |
| `tokens.css` | Generated from `tokens.json` for convenience: custom properties and `@font-face` rules. Regenerate, never edit. |
| `fonts/` | IBM Plex Sans and Mono, OFL-1.1 |
| `components/bundle.css` | Reference styles, classes prefixed `cr-` |
| `components/bundle.js` | Reference script: `window.Crafter.icon(name, size)`, `Crafter.grain(name, width)`, `Crafter.mount(root)`; holds all icon and grain drawings inline |
| `components/<Name>/preview.html` and `README.md` | One reference preview and its guidelines per control |
| `assets/Icons/` | 49 interface icons as SVG, 24 px grid, 1.5 px stroke; `order.json` gives the display order |
| `assets/Wood/` | 18 species pictograms, and `wood-types.json` with the properties table as data |
| `assets/Grain/` | 18 long-cut grain swatches |

## Using it in the app

- `packages/ui` should expose React components that produce the same markup and classes as the previews. The previews are the visual specification.
- Preview files expect `tokens.css`, the fonts, `bundle.css` and `bundle.js` to be loaded by the page that hosts them; they are not standalone.
- Seed the `material` table from `assets/Wood/wood-types.json`.
- Two colours, `taupe` and `copper`, fail text contrast on paper by design. Their usage notes in `tokens.json` restrict them to marks and borders on the stated grounds; use `taupe-deep` and `copper-deep` for text.
- Wood figures are typical reference values. Durability classes for oak, larch, pine, spruce, elm, cedar, robinia and teak were checked against published EN 350 listings; the rest, and all density and hardness values, come from general reference knowledge and were not checked.
