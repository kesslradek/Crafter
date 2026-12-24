# Spike S6: stamping while the model is open in FreeCAD

Result of spike S6 (guidelines section 13), roadmap task V1.4. Run and written on 24 December 2026. Last true on 24 December 2026.

**Status: partly answered, not closed.** The headless half is done: the guards that refuse a stamp when the file moved are built and tested. The interface half, what FreeCAD's interface does when the file under an open document is replaced, needs the owner at the keyboard; the procedure is in section 5. Until it is run, "saving from FreeCAD after a stamp removes the new IDs" is an inference from how FreeCAD documents work, not an observation.

## 1. Question

As worded in guidelines section 13: does stamping an ID or changing a parameter while the file is open in FreeCAD ever lose work?

Broken down for V1.4:

1. Can a stamp overwrite work the owner saved in FreeCAD after the import? (Headless: yes, it is testable by changing the file between the steps.)
2. Can the owner's FreeCAD overwrite the stamp? (Interface only.)
3. Does FreeCAD notice that the file under an open document was replaced? (Interface only.)
4. Does the stamped file look the same as before in the interface: visibility, colours, camera, thumbnail? (Interface only; see section 3.3 for why this matters.)

## 2. Method

**Machine.** The owner's Mac, Apple silicon, macOS 26.7.3. FreeCAD 26.3.0 (`/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd`), headless only. The interface was not started: it would open windows on the owner's desktop.

**What was run.** The `stamp` job (`packages/bridge/src/stamp.ts`, `packages/bridge/freecad/crafter_stamp.py`) against temporary copies of both fixtures, through the Vitest suite `packages/bridge/src/stamp.test.ts`:

```
pnpm test:unit --project bridge
```

The guard tests use the test seam `stampModel(runner, input, { beforeSwap })`, which runs after the FreeCAD job has written and verified the stamped file and it has been copied beside the model, and before the last check and the swap. The seam changes the model file the way another writer would.

The interface-data comparison (section 3.3) was made with a scratch script that opened each fixture copy with `freecadcmd`, saved it with `saveCopy()` and `saveAs()` to a new path, with and without a `CrafterId` added, and compared the zip entries with Python's `zipfile`; the same comparison is now in the test suite (`crafter_test_inspect.py`).

## 3. Result

### 3.1 The guards

| Check | When | Refuses with |
| --- | --- | --- |
| The model's SHA-256 equals the hash from the last import | Before anything is copied | `model-changed`, stage `before-copy`, `moved: 'hash'` |
| The working copy's SHA-256 equals it too | In the FreeCAD job | `model-changed`, stage `in-job` |
| Modification time, size and inode equal those recorded at the start | After the job, immediately before the swap | `model-changed`, stage `before-swap`, `moved: 'mtime-or-size'` |
| The model's SHA-256 still equals the hash from the last import | Right after the previous check, before the swap | `model-changed`, stage `before-swap`, `moved: 'hash'` |
| The model's SHA-256 equals the stamped file's | After the swap | `model-changed`, stage `after-swap` (the replaced file is in `backup/`) |

Tested headless, each leaving the model as the other writer left it, no backup and no temporary file:

- The same bytes written again (a FreeCAD save that changed nothing): refused by the modification time.
- Different bytes with the same size, written in place and the modification time put back to the second it had (a writer that preserves times): refused by the hash.
- A wrong expected hash: refused before anything is copied, without starting FreeCAD.

The swap itself: the old file is hard-linked into `backup/`, then the stamped file is renamed over the model. The model's path always names a whole file, old or new.

### 3.2 What the guards do not protect against

- **FreeCAD holding the old document in memory.** If the model is open in FreeCAD during a stamp, FreeCAD still has the document as it was. When the owner then saves in FreeCAD, it writes that document over the stamped file and the new IDs are gone. Nothing in Crafter can prevent it, because Crafter cannot tell that the file is open (guidelines 7.3). It is detected at the next import: the hash differs from the one the stamp returned, and the stamped codes are missing from the model, so Crafter shows them as "geometry missing" and the objects as unlinked again. Inferred; section 5 tests it.
- **A save in the window between the last check and the rename.** Two `stat` and hash calls and one `link` run between the check and the rename; a FreeCAD save that lands in those microseconds is overwritten by the stamp. The replaced bytes would then be in `backup/` only if FreeCAD wrote them before the link; otherwise they are lost. Not reproducible on purpose; the window is small, not zero.
- **A FreeCAD save that does not change the time, size or bytes.** Nothing is lost then, so nothing needs catching.
- **The Node process killed between the copy beside the model and the rename.** The model is intact; one hidden `.crafter-stamp-*.FCBak` stays beside it.

### 3.3 Interface data, which bears on question 4

A headless save drops all of it. On both fixtures, `freecadcmd` saving the document to a new path (`saveCopy()` or `saveAs()`, with or without a change) writes no `GuiDocument.xml`, none of the files it refers to (`ShapeAppearance*`, `LineColorArray*`, `PointColorArray*`) and no `thumbnails/Thumbnail.png`: 20 of the pinwheel lamp's 27 entries and 251 of the hex pendant's 356. Those hold each object's colour and display mode, the interface's own visibility, the camera and the tree state. The other entries keep their names and order; `Document.xml` changes only in `ProgramVersion`, the document label and one status bit per `Visibility` property, and every shape file is rewritten with the same geometry.

So a plain headless stamp would give the owner back a model with every colour, the camera and the thumbnail gone. The stamp therefore carries the original's interface entries over into the stamped file, unchanged and byte for byte, behind the option `interfaceData: 'carry-over'` (the default; `'drop'` keeps FreeCAD's headless save as it is). The trade-off and the reasons for the default are in `packages/bridge/README.md`, section "Interface data". Headless, the carried bytes were checked equal to the original's after one and after two stamps, and FreeCAD reopens the file with the same objects and IDs. **Whether the interface reads the carried data as before is not verified.**

Also found: `saveAs()` to a temporary path renames the document after that path (the label `pinwheel_lamp_test` became the temporary file's name). The stamp uses `saveCopy()`, which does not, on a working copy that has the model's own file name.

### 3.4 Not covered

- Everything with the interface open: questions 2, 3 and 4. Section 5.
- `set-parameters`, which will write the same way and needs the same test.
- A model on a network or external volume, where hard links or `fsync` behave differently (the code falls back to a copy for the backup).

## 4. Consequence

- The guards stay as built: hash before, hash and modification time immediately before the swap, refusal when either moved. They protect against a stamp overwriting a save; they cannot protect a stamp from a later save by FreeCAD.
- The reconcile screen's warning ("saving from FreeCAD afterwards would remove the new IDs") stays as written until section 5 is run; then its wording follows the result (roadmap V1.4, V1.7).
- If section 5 shows FreeCAD does not notice the replaced file and overwrites it on save, the screen should ask the owner to close the model in FreeCAD before stamping and reopen it after, and the next import should name the lost codes. If FreeCAD notices and offers to reload, the screen can say that instead.
- The guidelines section 13 row for S6 should read "partly answered" with a link to this file (the main session owns the guidelines).

## 5. The interface half: procedure for the owner (about ten minutes)

Run from the repository root, on a checkout that contains roadmap task V1.4 (branch `v1.4-stamp`, or `main` once it is merged), on a copy of the pinwheel fixture outside the repository. The commands below were checked headless in `zsh` on 24 December 2026; the steps in FreeCAD were not. Nothing here touches `fixtures/` or a real library. Write down the answer to every question in **bold**.

Setup, in Terminal:

```
cd ~/Desktop/Code/Crafter
export S6=~/Desktop/crafter-s6
rm -rf "$S6"; mkdir -p "$S6/model" "$S6/drop/model"
cp fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd "$S6/model/"
cp fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd "$S6/drop/model/"
```

The stamp command (used in steps 3, 6 and 9). It stamps whatever the file holds now, so it bypasses the import-hash check on purpose; the guard before the swap still runs:

```
stamp() { MODEL="$1" OBJECT="$2" CODE="$3" MODE="${4:-carry-over}" node --input-type=module -e "
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createBridge, resolveFreecadcmdPath } from './packages/bridge/src/index.ts';
const modelPath = process.env.MODEL;
const expectedSha256 = createHash('sha256').update(readFileSync(modelPath)).digest('hex');
const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath() });
const out = await bridge.stampModel({ modelPath, expectedSha256, interfaceData: process.env.MODE,
  operations: [{ op: 'set', objectName: process.env.OBJECT, crafterId: process.env.CODE }] });
console.log(out.ok ? { ok: true, sha256: out.sha256, backupPath: out.backupPath, interfaceData: out.interfaceData } : { ok: false, reason: out.reason, message: out.message });
"; }
```

The check command (used in steps 8 and 11): prints the file's hash, the parts with IDs and the solids without.

```
ids() { MODEL="$1" node --input-type=module -e "
import { createBridge, resolveFreecadcmdPath } from './packages/bridge/src/index.ts';
const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath() });
const out = await bridge.importModel({ modelPath: process.env.MODEL, outputDir: process.env.S6 + '/derived' });
console.log(out.ok ? { sha256: out.geometry.model.sha256, parts: out.geometry.parts.map((p) => p.crafterId + ' ' + p.objectName), unlinked: out.geometry.unlinkedSolids.map((u) => u.objectName) } : out.reason);
"; }
```

Interface data first (question 4), with the model closed:

1. `stamp "$S6/model/pinwheel_lamp_test.FCStd" Globe P-001` and `stamp "$S6/drop/model/pinwheel_lamp_test.FCStd" Globe P-001 drop`. Both print `ok: true`.
2. In FreeCAD, open `$S6/model/backup/pinwheel_lamp_test.<time>.FCStd` (the untouched original), then `$S6/model/pinwheel_lamp_test.FCStd` (carried over), then `$S6/drop/model/pinwheel_lamp_test.FCStd` (dropped). For each: **Are all six objects visible? Are the colours the same as the original's? Is the view (camera) the same? Is the tree the same? Does File > Open show a thumbnail?** Select Globe in the two stamped files: **Does the Property view show a "Crafter" group with CrafterId P-001? Is anything about Globe's look different from the original's?** **Did FreeCAD show any warning or error on opening (Report view)?** Close all three without saving.

The open-file case (questions 2 and 3):

3. Open `$S6/model/pinwheel_lamp_test.FCStd` in FreeCAD and leave it open. In Terminal: `stamp "$S6/model/pinwheel_lamp_test.FCStd" Plank1 P-002`. It prints `ok: true`.
4. Switch back to FreeCAD and wait ten seconds. **Does FreeCAD say anything about the file having changed on disk? If it offers to reload, do not accept yet; write down the exact wording.**
5. Select Plank1. **Does its Property view show CrafterId P-002?** (Expected: no; FreeCAD still shows the document it loaded.)
6. Make a visible change in FreeCAD: select Plank2 and change its colour (or move it 10 mm), then File > Save (Ctrl+S). **Did FreeCAD ask anything before saving? Did a `pinwheel_lamp_test.<time>.FCBak` appear in `$S6/model/`?**
7. Close the document in FreeCAD.
8. `ids "$S6/model/pinwheel_lamp_test.FCStd"`. **Is `P-002 Plank1` in the list, or is Plank1 back among the unlinked?** (Expected: unlinked; the save overwrote the stamp. `P-001 Globe` should still be there, because it was in the file FreeCAD opened.) **Is the change from step 6 in the file?**

The safe sequence:

9. With FreeCAD still running but the model closed in it: `stamp "$S6/model/pinwheel_lamp_test.FCStd" Plank1 P-002`. It prints `ok: true`.
10. Open the model in FreeCAD. **Does Plank1 show CrafterId P-002? Are the colours and the change from step 6 there?** Close it without saving.
11. `ids "$S6/model/pinwheel_lamp_test.FCStd"`: **P-001 Globe and P-002 Plank1 listed?**

If step 4 offered a reload, repeat steps 3 to 8 once more, this time accepting the reload in step 4, and write down whether Plank1 then shows P-002 and survives the save.

Send back the answers in bold and FreeCAD's exact messages. Afterwards `rm -rf "$S6"`.
