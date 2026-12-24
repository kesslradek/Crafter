# @crafter/web

The React client: what it contains today and how to run it. Last true on 24 December 2026 (roadmap task P0.7). The editor and the phone views follow in P0.8 and Phase 1.

It talks only to the API.

## What exists

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.tsx` | The entry. Imports `@crafter/ui/styles.css` once |
| `src/pages.ts`, `src/App.tsx` | The pages, chosen by `location.pathname`; no router |
| `src/dev/UiTestPage.tsx` | The component test page, at `/dev/ui` |
| `src/dev/PreviewFrame.tsx` | Shows a design-system `preview.html` in a frame, with the snapshot's `tokens.css`, `bundle.css` and `bundle.js`, bundled at build time |
| `vite.config.ts` | Vite with the React plugin. Both servers bind to `127.0.0.1` only |

Pages: `/` (nothing built yet), `/dev/ui` (the test page), anything else (says there is no page there).

## The component test page

```
pnpm --filter @crafter/web dev       # http://127.0.0.1:5173/dev/ui
pnpm --filter @crafter/web build     # into apps/web/dist
pnpm --filter @crafter/web preview   # serves the build at http://127.0.0.1:4173/dev/ui
```

For Button and Badge, the page puts the design system's own preview (left, run by `bundle.js` in its own document) next to the same rows rendered by the React components (right). The rows on the right are the ones `packages/ui/src/preview.test.tsx` compares with the preview's markup. Below that are the Button combinations the preview does not show: each variant at both sizes, with and without an icon, enabled and disabled.

At desk width the two columns sit side by side; when the page is narrower than about 480 px they stack.

What to check, at desktop width and at phone width (a browser's device mode is enough; the server is not reachable from another device):

- Left and right look the same: colours, fonts, sizes, icon drawing and position.
- The fonts are IBM Plex, not a system font.
- Hovering each button changes its fill as on the left.
- The Tab key reaches every enabled button and shows the focus ring: a paper gap and a copper ring. Disabled buttons are skipped.
- The disabled buttons have the sunken ground and muted text, not lowered opacity.

The page is in every build, not only in development, so that the built CSS is what gets compared.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/ui`. No file, database or bridge access. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project web`.
