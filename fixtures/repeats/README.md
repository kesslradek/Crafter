# Repeats fixture

A slatted lamp screen in which one piece is repeated in every way guidelines 7.1 and roadmap V1 decision D2 do not allow: a link, two kinds of Draft array, a Draft clone, a Part mirror, a Part compound, a binder, a PartDesign pattern that makes separate solids, and two kinds of copy. Roadmap V1.5. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `repeats_test.FCStd` | The screen |
| `repeats_test.expected.json` | What `import` must report, worked out from the generator |
| `repeats_copy_test.FCStd` | A part with `P-001` copied as a whole object, ID included |
| `repeats_copy_test.expected.json` | The import must stop with `duplicate-ids` |
| `generator/repeats_build.py` | Builds both headless; `build.log` ends with `OK` |

## What is inside `repeats_test.FCStd`, and what `import` reports

| Source | Repeat | How a beginner makes it | Reported as |
| --- | --- | --- | --- |
| `Slat` | `SlatLink` (`App::Link`) | Std LinkMake | `Slat` unlinked; `SlatLink` unsupported, `link` |
| `Rung` | `Array` (Draft ortho array, three plain copies) | Draft OrthoArray | `Rung` unlinked; `Array` unsupported, `array`, 3 solids |
| `Peg` | `Array001` (Draft ortho array of links) | Draft OrthoArray with "Link array" on | `Peg` unlinked; `Array001` unsupported, `array`, 3 solids |
| `Finial` | `Clone` (Draft clone) | Draft Clone | `Finial` unlinked; `Clone` unsupported, `clone` |
| `Bracket` | `BracketMirror` (`Part::Mirroring`) | Part Mirror | `Bracket` unlinked; `BracketMirror` unsupported, `mirror` |
| `PairLeft`, `PairRight` | `Pair` (`Part::Compound`) | Part Compound | both boxes unlinked; `Pair` unsupported, `compound`, 2 solids |
| `Slat` | `SlatBinder` (SubShapeBinder outside any body) | PartDesign SubShapeBinder | unsupported, `binder` |
| (none) | `FootRail`: one Body whose `LinearPattern` makes four feet that do not touch | PartDesign LinearPattern | unsupported, `pattern`, 4 solids |
| `Spacer` (P-001) | `SpacerCopy`: a new `Part::Feature` holding a copy of the shape | Part SimpleCopy | `Spacer` part P-001; `SpacerCopy` unlinked: a piece of its own, without the ID |
| `Spacer` (P-001) | `SpacerLink` (`App::Link`) | Std LinkMake | unsupported, `link` |

`helperCount` 10: the five repeats that are shape objects (two arrays, clone, mirror, compound), the binder, the pattern body and its sketch, pad and pattern. The two links are not shape objects. No convention findings.

`repeats_copy_test.FCStd`: `Spacer` with P-001 and `Spacer001`, made with `doc.copyObject`, which is what copy and paste and Edit → Duplicate selection do: all properties are copied, `CrafterId` included. The import stops with `duplicate-ids` naming both (guidelines 7.4); unchanged from before V1.5.

Draft names its own objects (`Array`, `Array001`, `Clone`); the labels say what each is. Object names are fixed once created.

## What `import` reported before roadmap V1.5

The screen failed with `duplicate-ids` on `Spacer` and `SpacerLink`: a link answers a question about `CrafterId` with its target's value, and the old code asked that way. With that link removed, the old import listed `BracketMirror`, `Clone` and `SlatBinder` as unlinked solids (copies proposed as parts), and `SpacerCopy`; it said nothing about `Slat`, `Rung`, `Peg`, `Finial`, `Bracket`, both arrays, `FootRail`, the compound and its two boxes, or `SlatLink`.

## Rebuilding

```
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/repeats_build.py
```

With `FREECAD_USER_HOME` pointing at an empty folder. Draft works headless on 26.3: `import Draft`, `make_ortho_array` (plain and link) and `make_clone` all ran, and the arrays' Python proxies load again when the file is reopened headless. A rebuild is byte-different; update the hashes in `packages/bridge/src/beginner-fixtures.test.ts` if the committed files are replaced.

## Limits

- Not in the file: Draft polar, circular, path and point arrays, `App::LinkGroup`, Std LinkMake on a body, links to objects in another file. The polar array was checked by hand to have the same proxy class as the ortho array; the rest are recognised by type, untested.
- Built headless: no `GuiDocument.xml`; how it opens in the interface was not checked (see `fixtures/partdesign-bodies/README.md`).
