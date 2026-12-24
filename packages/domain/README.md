# @crafter/domain

Last true on 24 December 2026. Skeleton only: created by roadmap task P0.1, filled by Phase 2 onwards.

Pure rules over plain data: the release gate, the cut list, seasonal movement, the revision diff (guidelines section 8, rule 3).

## May import

Only `@crafter/schema`, for its types. Not the database, the server, React or any Node API.

`pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project domain`.
