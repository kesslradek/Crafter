# P0.6: which GLB writer

Code kept so the comparison behind the `parts.glb` writer choice (roadmap P0.6) can be run again, written 24 December 2026. The decision and the numbers are in `packages/bridge/README.md`, section "parts.glb". Nothing here is used by the application.

| File | What it does |
| --- | --- |
| `repeat.sh` | Copies the hex pendant into a scratch folder and runs `compare.FCMacro` on the copy with an empty `FREECAD_USER_HOME`; prints the comparison and a summary of the bridge's GLB |
| `compare.FCMacro` | Writes the same 28 parts twice: with FreeCAD's `Import.export` after relabelling a working copy (neutral labels, then `CrafterId`, then a check), and with the bridge's `crafter_glb.write_glb`. Records size, node and primitive counts, triangle counts and times |

Run from the repository root, headless only: `spikes/glb-writer-choice/repeat.sh`.
