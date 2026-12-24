# Spike S2: scripts to repeat it

Code kept so spike S2 can be run again, written 24 December 2026. The result and its consequences are in `docs/spikes/S2-finished-size.md`. The method itself is not here: it is `packages/bridge/freecad/crafter_size.py`, the module the `import` job uses, so the spike measures the production code.

| File | What it does |
| --- | --- |
| `repeat.sh` | Copies both fixtures into a scratch folder, runs `s2_table.FCMacro` on each copy through `spikes/s1-bridge-on-macos/run_fc.py` with an empty `FREECAD_USER_HOME`, prints the tables, checks the fixture hashes |
| `s2_table.FCMacro` | For every solid that is a part or not consumed by another shape: axis-aligned box, finished size, axes, winning method, size from the principal axes alone, time. Then turns five parts by 20 seeded random rotations each and records the worst deviation of the finished size |
| `table.py` | Prints the JSON from `s2_table.FCMacro` as Markdown. Any Python 3 |

Run from the repository root, headless only:

```
spikes/s2-finished-size/repeat.sh
```
