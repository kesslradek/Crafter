# Spike S5: performance on the largest realistic model

The scripts behind `docs/spikes/S5-large-model.md`. They change nothing under `apps/`, `packages/`, `e2e/` or `fixtures/`; they use the bridge, the server and the web app as they are. Generated models and GLB files are not committed: they are rebuilt in a few seconds.

To repeat everything, from the repository root (about 75 minutes; needs FreeCAD 26.3 and Google Chrome, downloads nothing):

```
spikes/s5-large-model/repeat.sh /path/to/an/empty/scratch/folder
```

It ends with the result tables and `git status` of the four folders that must stay untouched.

| File | Runs in | Does |
| --- | --- | --- |
| `s5_chandelier_build.FCMacro` | `freecadcmd`, headless | Builds a chandelier with `S5_ARMS` arms into `S5_OUT`: 38 core parts and 24 per arm, every screw, nut, washer, cable and connector a part with its own `CrafterId`, on five layers, with a `Params` sheet. 9, 24 and 82 arms give 254, 614 and 2006 parts. Writes the `.FCStd`, a manifest and a log ending `OK` |
| `s5_coarse_glb.FCMacro` | `freecadcmd`, headless | Writes a `parts.glb` for a model with the bridge's own writer, but with an angular deflection (`S5_ANGULAR_RAD`) added to the bridge's 0.1 mm linear deflection, for the comparison in the result. Saves nothing |
| `bridge-import.mjs` | Node | The bridge's `import` job directly, for its own timings and the GLB summary |
| `servers.sh` | sh | Starts the server on a temporary library (127.0.0.1:47510), Vite (47511) and, with `prod`, a production build under `vite preview` (47512); stops exactly those processes |
| `preview.config.mjs` | Vite | The preview server's port and `/api` proxy, used by `servers.sh` |
| `server-reads.mjs` | Node | Through HTTP only: create, attach, import, adopt (three designs per model), every read ten times |
| `browser-model.mjs` | Node, Playwright driver, installed Chrome headless | The model view (load, turning, selection, picking, hiding a layer, finding, scrolling, memory) and the reconcile, cut list and print pages. `S5_MODE=prod` for the production build; `S5_GLB_DIR` serves `<code>.glb` files instead of the server's `parts.glb` |
| `bench.mjs` | Same | In the app's page, with the app's own modules: `parsePartsGlb` step by step, and the same parts drawn as the viewer draws them and in variants (faces only, edges only, merged per layer) |
| `profile.mjs` | Same | Chrome's CPU profiler during the load, a selection, a keystroke in the finder and hiding a layer, summed by library |
| `pick-check.mjs` | Same | Whether a click selects the part the probe says is under the pointer, fresh and after the part panel opened and closed |
| `screenshots.mjs` | Same | The model view of a chandelier with the bridge's mesh and with the coarser one, whole and close up |
| `report.mjs` | Node | Prints the tables from the JSON files |

The measurement scripts are plain `.mjs` because they drive a browser and read untyped JSON; `spikes/` is outside `pnpm lint` and `pnpm typecheck` by the repository's configuration.

Rules kept, from spike S1: every FreeCAD run is a `.FCMacro` (no file named like a Python module), started through `spikes/s1-bridge-on-macos/run_fc.py` with a fresh empty `FREECAD_USER_HOME`, stdin closed and a hard timeout, and judged by the file it writes, not by its exit code.
