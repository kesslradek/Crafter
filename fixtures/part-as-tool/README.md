# Part-as-tool fixture

Pieces that are also used to cut their own hole or recess in another piece. Roadmap V1.5. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `part_as_tool_test.FCStd` | The model |
| `part_as_tool_test.expected.json` | What `import` must report, worked out from the generator |
| `generator/tool_build.py` | Builds it headless; checks that each piece fills its hole exactly; `build.log` ends with `OK` |

## What is inside, and what `import` reports

Three ways of modelling the same idea, side by side:

| Objects | How | Reported |
| --- | --- | --- |
| `Base` − `Dowel` = `BaseBored` | Part Cut; the dowel has `CrafterId` P-001 | `Dowel` is part P-001, measured as the whole dowel (10 × 10 × 50 mm). An object with an ID is a part whatever uses it |
| `BaseBored` − `DriverBlock` = `BaseFinished` | Part Cut; the LED driver has no ID | `BaseFinished` unlinked (30 × 120 × 200 mm). **`DriverBlock` is a helper, and nothing reports it** |
| `Upright` and `UprightPeg` | Two PartDesign bodies. The upright's pocket is sized by `peg_d` and `peg_length`, the same parameters as the peg; neither body uses the other | Both unlinked |

`helperCount` 9: `Base`, `BaseBored`, `DriverBlock`, and the sketches and features of the two bodies.

## The decision on a piece that cuts without an ID

A solid with no `CrafterId` that another object builds from is a helper. That is the same rule that keeps the hex pendant's 55 cutters and blanks out of the parts list, and nothing in the file tells the LED driver from a cutter: both are solids used as the `Tool` of a Cut, and both may sit inside or stick out of what they cut. Visibility could tell them apart and is not used, by decision (guidelines 7.1). So:

- **Supported:** a piece with an ID is a part whatever uses it (`Dowel`).
- **Recommended:** size the recess from the same parameters as the piece, and do not cut with the piece (`Upright`, `UprightPeg`). The modelling guide teaches this.
- **Not detected:** a piece without an ID used as a cutter (`DriverBlock`). The test asserts it stays a helper, so a future change to the rule shows.

Before roadmap V1.5 the import found P-001 and `BaseFinished`, and dropped both bodies without a word (the PartDesign `_Body` back-link, `fixtures/partdesign-bodies/README.md`).

## Rebuilding

```
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/tool_build.py
```

With `FREECAD_USER_HOME` pointing at an empty folder. A rebuild is byte-different; update the hash in `packages/bridge/src/beginner-fixtures.test.ts` if the committed file is replaced. Built headless: no `GuiDocument.xml`; how it opens in the interface was not checked.
