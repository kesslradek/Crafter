# Crafter

Plans complete enough to build from.

Crafter is a single-user local tool for designing wooden light fittings. FreeCAD holds the 3D model; Crafter holds materials, joints, steps, checks, layers, placeholders and notes, and refuses to release a plan while anything is missing.

This repository currently contains the handover from the planning phase and the plan for the first version. No application code exists yet.

## Contents

| Path | What |
| --- | --- |
| `CLAUDE.md` | Instructions for Claude Code. Loaded automatically. |
| `docs/guidelines.md` | Technology, data and development guidelines. Binding. |
| `docs/requirements.md` | Functional requirements FR-01 to FR-61, release gate, delivery order |
| `docs/handover.md` | State at the end of planning: decisions, what is proven, and the standing instructions for Claude Code |
| `docs/README.md` | Index of every document |
| `docs/environment.md` | Tools, versions and paths on the development machine |
| `roadmap/V0.md` | Plan and task status for the first version |
| `packages/ui/design-system/` | Snapshot of the Crafter design system: tokens, fonts, icons, wood pictograms, grain swatches, reference controls |
| `fixtures/hex-pendant/` | Reference FreeCAD model with 28 identified parts, its expected parts list, and the scripts that build and verify it |
| `fixtures/pinwheel-lamp/` | Small FreeCAD model with no part IDs, plus STEP and GLB exports |
| `spikes/browser-fcstd-reader/` | Source of the test that read a `.FCStd` directly in a browser |

## Getting started

1. Open the folder in VS Code and start Claude Code. It reads `CLAUDE.md` first.
2. Work from `roadmap/V0.md`: section 3 lists the decisions still open, section 5 the tasks.

## Requirements on the machine

- FreeCAD 26.3.x. The fixtures were built with 1.1.3; the hex pendant check passes on 26.3.0
- Node.js 26 (`.nvmrc`) and pnpm 12

Details are in `docs/environment.md`.
