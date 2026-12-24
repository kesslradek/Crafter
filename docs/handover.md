# Crafter: handover to development

Written 24 December 2026, at the end of the planning phase. For Radek and for Claude Code.

This note records what was decided, what was tested, what was only assumed, and what to do first. `docs/guidelines.md` is the rulebook; this is the state of play.

Amended 24 December 2026, after the first session on the owner's Mac: sections 3, 4 and 7 point to `roadmap/V0.md`, and section 10 (standing instructions for Claude Code) is new. Nothing else was changed, so sections 1 to 9 describe the end of planning, not today: the FreeCAD version, the first prompt in section 8 and the "not yet" statements are historical.

## 1. What exists

| Thing | Where | Status |
| --- | --- | --- |
| Functional requirements, 59 of them | `docs/requirements.md` | Agreed. Exported from the Claude doc at revision 64. |
| Technology, data and development guidelines | `docs/guidelines.md` | Version 1. Decisions made; six assumptions still to test. |
| Design system: colours, type, spacing, 49 icons, 13 controls, dos and don'ts, wood types | `packages/ui/design-system/` | Fundamentals only. No screens designed. |
| Hex pendant fixture, 28 parts with permanent IDs | `fixtures/hex-pendant/` | Built, verified, scripts included |
| Pinwheel lamp fixture, 6 parts, no IDs | `fixtures/pinwheel-lamp/` | Built, verified, scripts included |
| Browser `.FCStd` reader | `spikes/browser-fcstd-reader/` | Worked once; reference only |
| Application code | — | None |

The two documents that live in Claude are the masters for requirements and design system. Claude Code cannot open them; it reads the copies here.

- Requirements: https://claude.ai/artifact/G74HkAqwsxoY27szCbR1YL
- Design system: https://claude.ai/artifact/BAnXgZxeuuCXTF6YejbA2i

Two diagrams in the requirements doc did not export: the data-model overview and the placeholder flow. The data model is now described fully in `docs/guidelines.md` section 6. The placeholder flow is: open → reserved (space held in the model) → resolved (real item chosen and checked to fit); an item larger than its reserved space reopens the placeholder (FR-46, FR-47).

## 2. Decisions, in the order they were made

| # | Decision | Why |
| --- | --- | --- |
| 1 | Build a custom tool around FreeCAD | Owner's direction, after a survey of existing software and a review of how far FreeCAD can be integrated |
| 2 | FreeCAD is the geometry master | Open file format, scriptable headless, parametric through spreadsheet aliases and expressions |
| 3 | One user. Other craftsmen work from packs and never touch the tool | Stated by the owner; removed approvals, conflict handling and two requirements (FR-36, FR-40) |
| 4 | Crafter edits everything except 3D geometry; key dimensions are the one overlap | Avoids building a CAD editor |
| 5 | The 3D model is the way in: click a part to highlight it and open its own preview and specifications | Owner request; FR-54 to FR-57 |
| 6 | Permanent part IDs live in the FreeCAD file as a `CrafterId` property | Survives renaming and reshaping; tested |
| 7 | Six fixed layers: base, wood, electrical, stone and metal, finish, safety. Safety can never be hidden | FR-37 to FR-43 |
| 8 | Visual language: the owner's six-colour palette, IBM Plex, espresso primary buttons, copper only as the "live" mark | Contrast-checked; see the design system README |
| 9 | Local web app, TypeScript, React, three.js, SQLite; bridge to `freecadcmd`; no Docker | `docs/guidelines.md` sections 1 to 3 |
| 10 | SQLite is the truth for drafts; a frozen snapshot is the truth for a released revision | `docs/guidelines.md` section 5.1 |
| 11 | The browser never parses `.FCStd`; the bridge exports meshes | Real models contain helper shapes only FreeCAD can sort out |
| 12 | The phone reads released plans and captures; it never edits | Removes sync conflicts entirely |

## 3. What has been tested

All on Linux with FreeCAD 1.1.3 installed from conda-forge. Nothing was run on the owner's Mac during planning.

Since then (24 December 2026): the hex pendant check passes on the Mac with FreeCAD 26.3.0, which is the version installed there and now the supported one (guidelines section 3). The evidence and what it does not yet cover are in `roadmap/V0.md` section 2.

| Claim | Evidence |
| --- | --- |
| A model can be built and recomputed headless with `freecadcmd` | Both fixtures are built by script |
| Custom properties on ordinary Part objects survive save and reopen | `verify.py` finds 28 unique `CrafterId`s after reopening |
| Parameter changes recompute the whole model and can be validated | Hex pendant resized across 520 to 1200 mm, different sections and drops: every part one valid solid, no overlaps. Pinwheel plank 1400 → 1200 → 1400 mm |
| The six ring segments fill the ring exactly | Summed volume equals the analytic ring volume minus groove and hole, to 1 mm³ |
| STEP export works headless | `fixtures/pinwheel-lamp/lamp.step` |
| GLB export works, after tessellating each shape | `fixtures/pinwheel-lamp/lamp.glb`. Node names are object labels |
| A `.FCStd` can be read and drawn in a browser without FreeCAD | `spikes/browser-fcstd-reader/` |
| The fixture scripts are portable | Rebuilt in a scratch folder on 24 December; the rebuilt file passes against the committed parts list; a tampered list fails |
| Design-system text and mark colours meet contrast | Checked by script: text pairs at least 4.5:1, marks and borders at least 3:1. `taupe` and `copper` fail as text on purpose and are restricted in their usage notes |

## 4. What has not been tested

These are spikes S1 to S6 in `docs/guidelines.md` section 13. In short:

- S1: the bridge on macOS, and where `freecadcmd` is. Partly answered on 24 December; see `roadmap/V0.md` section 2 and task P0.2.
- S2: finished size along a part's own axes.
- S3: TechDraw and DXF export headless.
- S4: an iPhone using the app over HTTPS on the home network, for offline use.
- S5: viewer performance on a large model.
- S6: writing to a `.FCStd` while it is open in FreeCAD.

Also untested: every library named in the stack, in combination. The guidelines choose them; nobody has installed them together yet.

## 5. Things to know that are easy to miss

- **Fixture dimensions are invented.** The hex pendant was sized by eye from a photo. The pinwheel lamp uses placeholder numbers.
- **Helper shapes.** The hex pendant has 87 objects: 28 parts, 55 helper shapes, 3 groups, 1 spreadsheet. Filter by `CrafterId`, never by visibility.
- **Extra `Crafter*` properties in the fixture** (`CrafterLayer`, `CrafterMaterial`, `CrafterKind`, `CrafterNote`) are import hints. After first import, Crafter's database owns those facts.
- **Identical parts.** Segments 2 to 6 are congruent but rotated, so their axis-aligned boxes differ (271 × 410 and 473 × 60). Grouping must not rely on bounding boxes.
- **GLB node names** come from the object label. The bridge has to set labels to IDs on its temporary copy before exporting.
- **Headless-built documents open with everything hidden** in the FreeCAD interface. The fixtures were fixed in a second pass with the interface running.
- **Wood data** in `wood-types.json` is typical reference data of mixed confidence; see `packages/ui/design-system/SNAPSHOT.md`.
- **The design system has no screens.** The viewer, part panel, reconcile screen and phone step view need designing before they are built.
- **Legal points in the requirements are a starting list, not advice.** FR-20 and the release gate's electrical check need confirming with a test laboratory before anything is sold.

## 6. Open points for the owner

Raised at the end of planning and not yet answered. None blocks Phase 0.

1. The requirements' first step, planning one real lamp by hand with a real electrician, has not been done. Until it is, the schema in the guidelines is an informed guess.
2. How is a natural piece such as a hollow log represented in the FreeCAD file? Proposed: an envelope solid with a `CrafterId`, with limits and photos in Crafter (FR-10). Not tested on a real design.
3. Which screens to design first, and when.
4. A first usable slice and a rule for when to stop: import a model, click a part, edit its record, print a cut list; then use it on one real design before going further.
5. Whether current FreeCAD modelling habits match the conventions in `docs/guidelines.md` section 7.1.
6. An early review of a mocked electrical pack by the electrician.

A second multi-trade fixture, such as a standing lamp with a stone base, would make the layers testable with something realistic.

## 7. Phase 0 tasks

In order. Each has a check that says it is done.

The working plan for these tasks is `roadmap/V0.md`: breakdown, order, versions to pin, open decisions and status. The table below is the planning-phase original and is not updated; where the two differ, the roadmap is current.

| ID | Task | Done when |
| --- | --- | --- |
| P0.1 | Create the pnpm workspace with the layout in guidelines section 9: TypeScript strict, ESLint, Prettier, Vitest; root scripts `lint`, `typecheck`, `test` | The three commands run and pass on an empty workspace; `CLAUDE.md` commands section updated |
| P0.2 | Spike S1: find `freecadcmd` on the Mac, record path and version in a settings example, run `fixtures/hex-pendant/generator/verify.py` | `verify.log` ends with `PASS` on macOS; any difference from Linux is written into guidelines section 12 |
| P0.3 | `packages/schema`: Drizzle tables for `layer`, `trade`, `material`, `design`, `revision`, `plan_object`, `part`, `parameter`; first migration; seed layers and materials (from `wood-types.json`) | A temporary library can be created and migrated in a test; foreign keys are on; the conventions in section 5.3 hold |
| P0.4 | `packages/bridge`: Node wrapper with job file in, result file out, timeout and queue; the `import` job producing `geometry.json` | Integration test on the hex pendant: 28 parts, IDs and volumes match `hex_pendant_test.parts.json`; on the pinwheel lamp: 6 unlinked solids, 0 parts |
| P0.5 | Spike S2: finished size along the part | `import` reports 473.4 × 60 × 45 mm for every ring segment, within 0.1 mm, or the fallback in section 13 is adopted and written down |
| P0.6 | `import` also writes `parts.glb` with node name = `CrafterId` | The GLB has 28 named nodes; opening it in any glTF viewer shows the pendant |
| P0.7 | `packages/ui`: load `tokens.css` and fonts; an `Icon` component over the SVG set; port `Button` and `Badge` as the pattern for the rest | A test page renders both controls matching their `preview.html` |

Phase 1 then starts with the reconcile screen and the viewer (guidelines section 14).

## 8. First prompt for Claude Code

Paste this to start:

```
Read CLAUDE.md, then docs/guidelines.md and docs/handover.md in full, and skim
docs/requirements.md and packages/ui/design-system/README.md.

Then do task P0.1 from docs/handover.md section 7 and stop. Before writing any
code, tell me:
1. anything in the guidelines you think is wrong or underspecified for P0.1 to P0.7,
2. the exact versions of each tool you intend to pin, checked against what is
   current today,
3. the files you will create.

Wait for my go-ahead after that list.
```

## 9. How FreeCAD was run during planning

For reference when reproducing on another machine.

```
# install (Linux, no system packages needed)
micromamba create -n fc -c conda-forge freecad=1.1.3

# headless
freecadcmd script.py

# with the interface but no screen (Linux)
xvfb-run -a -s "-screen 0 1600x1200x24" freecad script.py
```

- Scripts receive their paths through environment variables rather than command-line arguments, which FreeCAD may try to open as files.
- Scripts that need the interface end with `os._exit(0)`; if one fails before that line, FreeCAD stays open and the command hangs. Run them with a timeout.
- After FreeCAD is killed, delete its recovery files before the next interface run, or it waits on a recovery dialog.

## 10. Standing instructions for Claude Code

Set by the owner on 24 December 2026. They apply to every session, alongside `docs/guidelines.md` section 10.7.

### 10.1 Subagents

This covers every agent Claude Code starts on this project: Agent tool calls, workflow scripts, and review or exploration agents.

- **Model: Opus 5.5 (`claude-opus-5-5`) at most.** Sonnet 5.5 or Haiku 5.5 may be used for small mechanical jobs.
- **Never Fable**, whatever model the main session runs on.
- **Reasoning effort: `high` at most.** Never `xhigh` or `max`.
- Set the model and the effort explicitly on every spawn. Do not rely on inheritance: a fork takes the main session's model, so forks are not used while the main session runs on Fable.
- If a task seems to need more than Opus 5.5 at high effort, the main session does it itself or asks the owner. It does not raise the limit.

### 10.2 Documentation

Documentation is kept current, and it is kept as a set of small documents with one job each, not as one document that collects everything.

- **A change is not done until the documents it makes untrue are corrected, in the same change.** This extends the definition of done in `docs/guidelines.md` section 10.6 from the guidelines to every document.
- **One topic per file, one home per fact.** Other documents link to the home; they do not copy it. This is the rule the data already follows (guidelines section 2).
- **No catch-all.** This handover is a snapshot of the planning phase. New state is not appended to it. It goes where the table below says.
- **Split a document** when it starts to cover a second topic or passes roughly 400 lines.
- **Every document says what it is and when it was last true** in its first lines.
- **`docs/README.md` is the index**: one line per document, what it is for, and when to update it. A new document is added to the index in the same change.

| Kind of information | Home |
| --- | --- |
| What the tool must do | `docs/requirements.md`. A copy of the master kept in Claude; replaced as a whole, never edited by hand |
| Binding rules and decisions | `docs/guidelines.md` |
| State at the end of planning, and these standing instructions | `docs/handover.md` |
| Plan and task status for a version | `roadmap/V<n>.md`, one file per version |
| The result of a spike | `docs/spikes/S<n>-<name>.md`: question, method, result, date, consequence. Guidelines section 13 keeps only the status and a link |
| Machine set-up: tools, versions, paths | `docs/environment.md` |
| What a package is, its public surface, how to test it | `packages/<name>/README.md` or `apps/<name>/README.md` |
| What a fixture contains and how to rebuild it | `fixtures/<name>/README.md` |
| How things must look | `packages/ui/design-system/`. A snapshot; replaced as a whole, never edited by hand |
| Entry point and the rules that are easy to break | `CLAUDE.md`. Kept short; it points to the documents above |
