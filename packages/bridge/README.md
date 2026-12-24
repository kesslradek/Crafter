# @crafter/bridge

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by P0.4 to P0.6.

The Node wrapper around `freecadcmd` and the Python job scripts it runs (guidelines section 7).

## May import

`@crafter/schema`. Nothing from an app.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project bridge`.
