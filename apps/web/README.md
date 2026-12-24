# @crafter/web

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by P0.7 and P0.8, then Phase 1.

The React client: the desktop editor and the phone views. It talks only to the API.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/ui`. No file, database or bridge access.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test --project web`.
