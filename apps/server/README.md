# @crafter/server

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by P0.8, then Phase 1.

The Hono API: reads, commands, the bridge job queue and PDF rendering (guidelines section 8). It is the only writer of the database.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/bridge`.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project server`.
