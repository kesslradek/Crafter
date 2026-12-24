# @crafter/schema

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by P0.3.

Drizzle tables, Zod types and migrations for one library's database (guidelines sections 5 and 6).

## May import

No other workspace. It is the bottom of the dependency order.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project schema`.
