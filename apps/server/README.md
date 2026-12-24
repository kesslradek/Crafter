# @crafter/server

What the Crafter server is today, how to start it and how it is tested. Last true on 24 December 2026, after roadmap task P0.8 (the stack smoke test).

The Hono API: reads, commands, the bridge job queue and, later, PDF rendering (guidelines section 8). It is the only writer of the database. Today it holds the smoke test only: a health route and two development routes. There is no real library yet, no command and no persistence.

## May import

`@crafter/schema`, `@crafter/domain`, `@crafter/bridge`. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## What exists

| Path | What it is |
| --- | --- |
| `src/main.ts` | The entry. Reads the environment, makes a temporary library, binds the app to 127.0.0.1, removes the library on stop |
| `src/app.ts` | `createApp(options)`: the Hono routes, no network. Tests call `app.request()` on it |
| `src/config.ts` | The environment variables, parsed with Zod |
| `src/temp-library.ts` | A throwaway library under the system temporary folder, made with `createLibrary` from `@crafter/schema` |
| `src/fixture-import.ts` | Development only: copies a committed fixture into the temporary library and runs the bridge's `import` on the copy, once |

The response shapes live in `@crafter/schema/api` (`packages/schema/src/api.ts`), so the server builds and the client parses the same contract.

## Starting it

Node runs the TypeScript directly; there is no build step.

```
node apps/server/src/main.ts                         # health route only
CRAFTER_DEV_ROUTES=1 node apps/server/src/main.ts    # with the development routes, for /dev/viewer
```

It prints its address and the temporary library's folder. Ctrl-C (SIGINT) or SIGTERM stops it: it waits for a running FreeCAD job to end, closes the database and deletes the temporary folder. If the port is taken it says so and exits 1; it never stops another program.

| Variable | Default | What it does |
| --- | --- | --- |
| `CRAFTER_SERVER_PORT` | `4310` | Port on 127.0.0.1. Vite's development server proxies `/api` to the same variable's value |
| `CRAFTER_DEV_ROUTES` | off | Exactly `1` registers the development routes. Anything else, or unset, leaves them out: they answer 404 |
| `CRAFTER_FREECADCMD` | the macOS default | Which `freecadcmd` the bridge runs (`packages/bridge/README.md`) |

The server listens on `127.0.0.1` only (guidelines section 11). There is no setting for another address; LAN mode does not exist yet.

## Routes

| Route | Answer |
| --- | --- |
| `GET /api/health` | `{ ok, layerCount, freecadMajorMinor, devRoutes }`. `layerCount` is read from the library's database through Drizzle (6, the fixed layers); `freecadMajorMinor` is the version the bridge accepts (`26.3`) |
| `GET /api/dev/fixtures/:fixture/parts` | Development. `{ ok, fixture, parts: [{ id, label, finishedSizeMm, layerHint }] }`, sizes from `geometry.json`, sorted ascending |
| `GET /api/dev/fixtures/:fixture/parts.glb` | Development. The `parts.glb` the import wrote, `model/gltf-binary`, `Cache-Control: no-store` |

`:fixture` is `hex-pendant`, the only fixture with parts. Every failure is JSON `{ ok: false, reason, message, issues?, bridgeReason? }` (`apiFailureSchema`): 400 `invalid-request` when a route input does not parse, 404 `not-found` for an unknown route or development routes that are off, 502 `import-failed` when the bridge fails (`bridgeReason` is the bridge's reason), 500 `internal` for a bug.

**The development import.** The first request to either development route copies `fixtures/hex-pendant/hex_pendant_test.FCStd` to `designs/dev-hex-pendant/model/model.FCStd` inside the temporary library and runs `import` on the copy, with its output in `designs/dev-hex-pendant/derived/` (guidelines 5.2). Every later request, including those that arrive while the job runs, shares that one result, so two FreeCAD processes never run for the same fixture. A failed import is forgotten and the next request tries again. Nothing under `fixtures/` is written. The import writes no database row: it builds the derived cache, so the part list is a read.

## Tests

`src/app.test.ts` and `src/config.test.ts`, through `app.request()` (no network): health, the development routes absent when off, a bad fixture name as a typed 400 that starts no import, a failed import as a typed 502 that is retried, and, with FreeCAD, three concurrent requests starting one import, the 28 parts `P-001` to `P-028` with a ring segment at 45 × 60 × 473.427 mm, the GLB's content type, `glTF` magic and 28 node names, and the fixture unchanged. `CRAFTER_SKIP_FREECAD=1` skips the FreeCAD part, as in the bridge.

The browser tests start this server themselves: see `apps/web/README.md`.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project server`.
