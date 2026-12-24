# Spike S1: scripts to repeat it

Code kept so spike S1 can be run again, written 24 December 2026. The result and its consequences are in `docs/spikes/S1-bridge-on-macos.md`. Nothing here is used by the application.

| File | What it does |
| --- | --- |
| `repeat.sh` | Runs every check of the spike in a new scratch folder and prints one line per result. `--with-owner-config` also compares against a copy of the owner's FreeCAD settings |
| `run_fc.py` | Runs `freecadcmd` once in its own process group with a hard timeout (macOS has no `timeout`); records exit code, wall time, survivors and files created under `FREECAD_USER_HOME`. Refuses to run if `FREECAD_USER_HOME` is not set |
| `glb_inspect.py` | Summarises a GLB from its JSON chunk: nodes, meshes, primitives, triangles, position extents. Standard library only |
| `probes/` | Small FreeCAD scripts, one behaviour each: exit codes, arguments, interpreter info, open without saving, saving, GLB export, label clashes, a job that hangs |
| `probes/entry_pattern/` | The `.FCMacro` entry pattern recommended for the bridge, with a passing and a failing job |

Run from the repository root, headless only:

```
spikes/s1-bridge-on-macos/repeat.sh
```

Rules it keeps: fixtures are copied before use and their hashes checked at the end; every run gets a fresh `FREECAD_USER_HOME`; nothing starts the FreeCAD interface. `CRAFTER_FREECADCMD` overrides the default `freecadcmd` path.
