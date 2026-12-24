# Model-conventions fixtures

Models that break the conventions of guidelines 7.1 on purpose, one rule per object, so every "check my model" finding and every unsupported-object reason that is not a repeat has a case. Roadmap V1.5 and V1.6. Built 24 December 2026 with FreeCAD 26.3.0, headless.

| File | What it is |
| --- | --- |
| `conventions_test.FCStd` | One broken rule per object |
| `conventions_no_params_test.FCStd` | Dimensions in a sheet that is neither named nor labelled `Params` |
| `conventions_sheet_label_test.FCStd` | A sheet named `Spreadsheet` and labelled `Params`; follows the conventions |
| `*.expected.json` | What `import` must report for each, worked out from the generator |
| `generator/conventions_build.py` | Builds all three headless; `build.log` ends with `OK` |

## `conventions_test.FCStd`

| Object | What is wrong | Reported |
| --- | --- | --- |
| `Params` | `foot_height` has no comment in column C | `param-without-comment`, B7 |
| `Params` | B8 holds 12 mm with no alias | `param-without-alias`, B8 |
| `Plinth` | `Height` typed as 30 mm; `plinth_height` is 30 mm | `literal-dimension`, `Height` |
| `ShelfSketch` | Width constraint typed as 200 mm; `plinth_length` is 200 mm | `literal-dimension`, `Constraints.shelf_width` |
| `ShelfPad` | `CrafterId` P-003 on the pad inside the `Shelf` body | `id-inside-body`. The part is measured from the pad, at the body's origin (0, 0, 0), not at the body's place (0, 150, 5). The body itself is listed as unlinked |
| `TwinBlocks` | A body whose one sketch holds two separate squares: two solids, P-001 | part problem `several-solids`; `part-several-solids` |
| `LooseTwins` | The same without an ID | unsupported, `several-solids`, 2 solids |
| `BrokenPiece` | A box with its top face missing, made into a solid: not valid, P-002 | part problem `invalid-shape`; `part-invalid-shape` |
| `LooseBroken` | The same without an ID | unsupported, `invalid-shape` |
| `Drawer` | A box in an `App::Part` (`Cabinet`) moved by 400 mm | unlinked, measured at (0, 0, 0) where its shape is stored; `placed-by-container` |
| `EmptyBody` | A body with a sketch and no pad | `body-without-solid` |
| the document | Unit system MKS (m, kg, s, °) | `unit-system-not-mm` |
| the document | Everything lifted 5 mm: lowest point 5, highest 45 | `not-at-z-zero` |

Eleven findings in all, blocking first. Before roadmap V1.5 the import listed the three parts with their problems, and `Drawer` and `Plinth` as unlinked, and reported nothing else: no finding existed, `Shelf` was dropped (PartDesign `_Body` back-link), and `LooseTwins`, `LooseBroken` and `EmptyBody` were silent helpers.

Not detectable, so not in the file: Z pointing another way than up.

## `conventions_no_params_test.FCStd` and `conventions_sheet_label_test.FCStd`

FreeCAD's interface names a new spreadsheet `Spreadsheet` and lets the owner change only its label, and an expression such as `Params.size` finds a sheet by its label. So the import reads the sheet named `Params` or, failing that, the one labelled `Params`.

- The no-params file has the dimensions in a sheet labelled `Dimensions`: no parameters, finding `no-params-sheet` with `sheetNames: ["Spreadsheet"]`. Before V1.5: no parameters, and nothing said.
- The sheet-label file has its sheet labelled `Params`: its one parameter, `size`, is read and there is no finding. Before V1.5: no parameters, and nothing said.

## Rebuilding

```
CRAFTER_FIXTURE_OUT=/absolute/scratch/folder /Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd generator/conventions_build.py
```

With `FREECAD_USER_HOME` pointing at an empty folder. A rebuild is byte-different; update the hashes in `packages/bridge/src/beginner-fixtures.test.ts` if the committed files are replaced. Built headless: no `GuiDocument.xml`; how they open in the interface was not checked.
