# Crafter documentation index

Last true on 24 December 2026.

One line per document: what it is for and when it changes. The rules for keeping these current are in `handover.md` section 10.2. A new document is added here in the same change that creates it.

| Document | What it is for | Update it when |
| --- | --- | --- |
| [`../CLAUDE.md`](../CLAUDE.md) | Entry point for Claude Code: reading order, rules that are easy to break, commands | A command, a path or the project's phase changes |
| [`../README.md`](../README.md) | What the repository is and what a machine needs to run it | The contents table or the machine requirements change |
| [`requirements.md`](requirements.md) | What the tool must do: FR-01 to FR-61, the release gate, the delivery order | Never by hand. It is a copy of the master kept in Claude and is replaced as a whole |
| [`guidelines.md`](guidelines.md) | Binding rules and decisions: stack, data ownership, schema conventions, bridge contract, definition of done | A decision in it changes, in the same change |
| [`handover.md`](handover.md) | State at the end of the planning phase, and the standing instructions for Claude Code (section 10) | Only section 10. The rest is a snapshot |
| [`environment.md`](environment.md) | The development machine: tools, versions, paths | A tool is installed, updated or moved |
| [`modelling-guide.md`](modelling-guide.md) | How to model in FreeCAD for Crafter, for someone new to FreeCAD. Read before the first real design | A convention changes, or the owner finds a step that does not match FreeCAD |
| [`spikes/`](spikes/README.md) | One file per spike, S1 to S6: question, method, result, consequence | A spike is run |
| [`../settings.example.json`](../settings.example.json) | The shape of a library's `settings.json`: FreeCAD path and expected version | A setting is added or renamed |
| [`../spikes/s1-bridge-on-macos/README.md`](../spikes/s1-bridge-on-macos/README.md) | Scripts that repeat spike S1 | FreeCAD is updated and the spike is run again |
| [`../spikes/s2-finished-size/README.md`](../spikes/s2-finished-size/README.md) | Scripts that repeat spike S2 and print its table | The finished-size method changes |
| [`../spikes/s5-large-model/README.md`](../spikes/s5-large-model/README.md) | Scripts that generate the large models of spike S5 and measure them (about 75 minutes) | The application's performance needs measuring again |
| [`../spikes/s7-part-sheet/README.md`](../spikes/s7-part-sheet/README.md) | Scripts that repeat spike S7 and redraw its part sheets | The method changes |
| [`../spikes/glb-writer-choice/README.md`](../spikes/glb-writer-choice/README.md) | The measurement behind writing `parts.glb` ourselves | Not expected to change |
| [`../roadmap/V0.md`](../roadmap/V0.md) | Plan and record of V0, the foundation. Built | One of its open points for the owner closes |
| [`../roadmap/V1.md`](../roadmap/V1.md) | Plan and task status for V1, the usable slice | A task starts or finishes, or a decision in it is taken |
| `packages/<name>/README.md`, `apps/<name>/README.md` | What each of the six workspaces is for and what it may import | The workspace gains a public surface or a command |
| [`../packages/ui/design-system/README.md`](../packages/ui/design-system/README.md) | How everything must look | Never by hand. The folder is a snapshot; see its `SNAPSHOT.md` |
| [`../fixtures/hex-pendant/README.md`](../fixtures/hex-pendant/README.md) | The reference model with 28 identified parts | The fixture changes |
| [`../fixtures/pinwheel-lamp/README.md`](../fixtures/pinwheel-lamp/README.md) | The small model with no part IDs | The fixture changes |
| [`../fixtures/starter/README.md`](../fixtures/starter/README.md) | The starter model the owner copies for a first design | The starter changes |
| [`../fixtures/twist-floor-lamp/README.md`](../fixtures/twist-floor-lamp/README.md) | A floor lamp of two twisted blades, with part IDs: free-form wooden parts whose box is not their size | The fixture changes |
| [`../fixtures/arc-floor-lamp/README.md`](../fixtures/arc-floor-lamp/README.md) | A floor lamp of one bent oak arc with a recessed light, with part IDs | The fixture changes |
| [`../fixtures/wave-shelf/README.md`](../fixtures/wave-shelf/README.md) | A wall shelf of flat slats, each a different profile, with part IDs: the largest model | The fixture changes |
| [`../fixtures/square-beam-pendant/README.md`](../fixtures/square-beam-pendant/README.md) | A hanging frame of four oak beams with halved corners, hung by four lines from one ceiling point, with part IDs: identical parts in groups of four | The fixture changes |
| `fixtures/partdesign-bodies/`, `repeats/`, `part-as-tool/`, `conventions/`, each with a `README.md` | Small models that prove what the import understands, reports or misses | The fixture changes |
| [`../spikes/browser-fcstd-reader/README.md`](../spikes/browser-fcstd-reader/README.md) | Source of the planning-phase test that read a `.FCStd` in a browser. Reference only | Not expected to change |

`docs/spikes/` holds written results. `spikes/` at the root holds the code of a spike that is kept for reference.
