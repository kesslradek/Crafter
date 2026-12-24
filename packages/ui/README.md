# @crafter/ui

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by P0.7.

React components that follow the design system, and the tokens generated from `design-system/tokens.json`. The `design-system/` folder is a snapshot and is never edited by hand; see its `SNAPSHOT.md`.

## May import

No file, database or bridge access. Components take data and callbacks; they do not fetch.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project ui`.
