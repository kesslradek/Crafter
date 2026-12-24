# Modelling for Crafter

How to model a light fitting in FreeCAD so that Crafter can turn it into a plan. Written 24 December 2026 for FreeCAD 26.3, roadmap task V1.6. **The interface steps were written without access to FreeCAD's interface: they follow the official FreeCAD documentation, not a session in FreeCAD, and need the owner's first read-through to confirm them.** Everything this guide says about what Crafter reads from a file was tested headless on FreeCAD 26.3.0 against the fixtures in `fixtures/` (`packages/bridge/README.md`).

Where a step needs the exact clicks, the guide names the command and its page in the FreeCAD documentation (`https://wiki.freecad.org/<page name>`). Menu paths quoted here were checked against those pages on 24 December 2026; the pages do not say which FreeCAD version they describe, so a menu may have moved in 26.3.

## 1. What Crafter needs from a model

FreeCAD owns the shapes. Crafter owns everything else in the plan: materials, joints, steps, the cut list. The two meet in the model file, and Crafter reads it in four ways that shape how you model.

- **One solid per physical piece.** A solid is a closed 3D shape with an inside. Each piece you will cut, buy or pick (a base block, a post, a log) is one solid, made as one object in FreeCAD. Crafter measures each solid for the cut list (thickness × width × length along the piece), and counts pieces by counting solids. A piece that is not its own solid is not in the plan.
- **Key dimensions in a sheet called `Params`.** Every dimension you might want to change (a height, a thickness, a hole size) is a named cell in one spreadsheet, with a sentence saying what it sets. The shapes read their sizes from that sheet. Crafter shows the sheet, and later will change values in it and let FreeCAD rebuild the model (FR-03, FR-59).
- **Millimetres, Z up, standing on Z = 0.** The model's underside (or the face it mounts by, such as a ceiling plate) sits at height zero, and up is up. Crafter measures in millimetres and assumes this orientation for its views.
- **Crafter adds one thing, and never touches your shapes.** When Crafter first sees a solid, it proposes a permanent code for it (`P-001`, `P-002`, …). When you confirm, it writes that code into the file as a property called `CrafterId` on the object, and does nothing else to the file. Crafter knows a piece only by that code: you can rename it, move it and reshape it in FreeCAD, and everything recorded about it in Crafter stays attached (FR-58). Shapes, positions and dimensions are only ever changed by you, in FreeCAD (or, later, by Crafter changing a value in `Params` for you).

A natural piece, such as a hollow log, is modelled as one solid that encloses the largest shape the piece may have: an envelope. Its size limits, required flat or bored areas and photos are kept in Crafter (FR-10). This was decided on 24 December 2026 and has not yet been tried on a real design.

## 2. Which way of modelling

FreeCAD offers several **workbenches**: sets of tools for one kind of work, chosen from the workbench selector in the toolbar or from View → Workbench (page `Std_Workbench`). Two of them make solids: Part, which combines ready-made shapes (boxes, cylinders) and cuts them with each other, and **PartDesign**, which builds one solid from drawings.

**Use PartDesign, with one Body per piece.** A **Body** (page `PartDesign_Body`) is one container that holds the history of one solid: the drawings and the steps made from them. Three reasons:

1. **One Body is one piece.** FreeCAD's documentation says a Body "is intended to model a single contiguous solid". That is Crafter's rule, so the tool and Crafter agree by construction: Crafter reads the Body as the piece and ignores the steps inside it (tested: `fixtures/partdesign-bodies`).
2. **It is what you will find in tutorials.** Most FreeCAD tutorials teach PartDesign first, so what you learn elsewhere applies here. (General knowledge; not checked tutorial by tutorial for this guide.)
3. **Its dimensions are naturally named.** Every size in a PartDesign piece is either a dimension in a drawing or a length of a step, and both can read `Params` directly.

The Part workbench works with Crafter too (both earlier test models are made with it), but it builds a piece from several helper shapes cut and joined together, and it is easier to end up with a piece that is also a cutting tool (section 5).

The starter model (section 3) is made this way. Each piece in it is built from the same four steps:

- a **sketch**: a flat drawing on a plane, made of lines and circles, held in place by **constraints** (rules such as "this line is horizontal" or "this length is 40 mm");
- a **pad**: the sketch's outline pushed out into a solid by a length;
- a second sketch with a circle;
- a **pocket**: the circle's outline cut into the solid, here through all of it.

The Body's shape is the shape of its **Tip**, the step the Body currently ends at; normally the last one.

## 3. The working method, on the starter model

The starter model is `fixtures/starter/starter_lamp.FCStd`: a table lamp stand of three pieces, a square base, an upright standing on it, and a cross arm on top, each with a cable hole, all sized by seven parameters. It follows every rule in section 1, has no `CrafterId` yet, and imports with three pieces found and nothing to fix. `fixtures/starter/README.md` lists what is inside.

### 3.1 Make a copy

Copy `starter_lamp.FCStd` (and `show_parts.FCMacro` beside it) to a folder of your own, outside this repository, and give the copy the name of your design. Never work on the file in `fixtures/`: tests check it is unchanged.

Once Crafter can create designs (roadmap V1.1), attaching your file to a design copies it into Crafter's library, and from then on the library's copy is the one you open in FreeCAD. That step does not exist yet.

### 3.2 Open it and look around

Open your copy in FreeCAD. The **tree view** lists every object in the file. The **property editor**, normally beside or below it, shows the properties of what you select (page `Property_editor`). The tree should show `Params` and three Bodies: Base, Upright, Cross arm. Each Body opens to show its sketches, pad and pocket, and an Origin with its planes and axes.

Every object has two names. The **label** is what the tree shows; you can change it at any time. The **name** is fixed when the object is made (`Base`, `UprightPad`) and is what expressions and Crafter's messages use. Crafter reports both and relies on neither.

The file was made by a script, without FreeCAD's interface, so it holds no view settings. It may open with everything hidden, or with sketches and planes showing. If you do not see three clean pieces, either run the macro once (Macro → Macros…, choose the folder holding `show_parts.FCMacro`, select it, Execute; page `Std_DlgMacroExecute`) or select the three Bodies in the tree view and press Space, which shows or hides what is selected (View → Visibility → Toggle visibility; page `Std_ToggleVisibility`). Then save. Neither was tried in FreeCAD.

> Screenshot wanted here: the starter model open, the three bodies in the tree view, the lamp stand in the 3D view.

### 3.3 Change a parameter

Double-click `Params` in the tree view. It opens as a spreadsheet: column A names each parameter, column B holds its value, column C says what it sets. The value cell in column B has an **alias**: a name the rest of the model uses to read it, such as `post_height`. An alias is set on a selected cell with the Set alias button or Ctrl+Shift+A (page `Spreadsheet_SetAlias`). It may hold only letters, digits and underscores, must start with a letter, and must not look like a cell address (`AB12`), a unit (`W`, `mm`) or a constant (`pi`, `e`).

To make the lamp taller, change the value of `post_height` from `300 mm` to `450 mm`. Then **recompute**: tell FreeCAD to rebuild every object that depends on what changed. FreeCAD calls this Refresh, Edit → Refresh, F5 (page `Std_Refresh`); it is greyed out when nothing needs rebuilding. The upright grows, and the cross arm moves up with it, because the arm's position reads `post_height` too. Change it back to `300 mm` before going on, or keep it: it is your copy.

Always write the unit with the value (`450 mm`). A value without one is a plain number to FreeCAD.

> Screenshot wanted here: the `Params` sheet with the three columns.

### 3.4 Tie a dimension to a parameter

An **expression** is a small formula in place of a typed number, such as `Params.post_height` or `Params.base_thickness + Params.post_height`. FreeCAD recalculates it on every recompute. Expressions are what make a parameter change reach the shapes; a typed number never changes.

To enter one, type `=` in the input field of a dimension, a pad length or a property; the expression editor opens (page `Expressions`). Where a field has no room for that, right-click the property in the property editor and choose Expression…. Refer to a parameter as `Params.` followed by its alias. Input fields that accept an expression show a small blue icon, which also opens the editor.

The starter model uses expressions in three places, and a new piece needs them in the same three:

- **Sketch dimensions.** Each size constraint in a sketch reads a parameter. The constraints are named after the parameter they read (`post_size_x`), so the sketch and the sheet use the same words.
- **Pad and pocket lengths.** The base's pad length is `Params.base_thickness`.
- **The Body's position.** A Body's **Placement** is where it sits and how it is turned: a position (x, y, z) and a rotation. The upright's Placement z is `Params.base_thickness`; the cross arm's is `Params.base_thickness + Params.post_height`. Edit a Placement in the property editor, or with Edit → Placement… (page `Placement`). Position a piece by its Body's Placement, not by drawing its sketch away from the origin: the piece then keeps a simple sketch, and its position is one readable expression.

### 3.5 Add a piece

As an example, add a block on top of one end of the cross arm, to carry the lamp holder.

1. **Parameters first.** In `Params`, add two rows below the last: `mount_size` = `30 mm`, comment "Lamp holder mount: square size"; `mount_height` = `25 mm`, comment "Lamp holder mount: height". Give each value cell its alias. Every new dimension starts here, so it has a name before anything uses it.
2. **A new Body.** Switch to the PartDesign workbench and create a Body (Part Design → Create body; page `PartDesign_Body`). Only one Body is active at a time, and new steps go into the active one; double-click a Body in the tree view to make it active. Give the new Body the label "Lamp holder mount".
3. **A sketch on the Body's own XY plane.** Create a sketch (Sketch → Create sketch; page `PartDesign_NewSketch`) and choose the XY plane of the new Body when asked. Draw a rectangle and make it symmetric about the sketch's origin; set its two sizes with the expressions `Params.mount_size`. The Sketcher's tools are described on the page `Sketcher_Workbench`. Close the sketch.
4. **A pad.** With the sketch selected, Pad (Part Design → Create an additive feature → Pad; page `PartDesign_Pad`). Type Dimension, Length `=Params.mount_height`.
5. **Place it.** In the new Body's Placement, set z to `Params.base_thickness + Params.post_height + Params.arm_thickness` and x to `Params.arm_length / 2 - Params.mount_size / 2`.
6. **Recompute, and change a parameter to see it follow.** Set `arm_length` to `220 mm`: the block should stay at the end of the arm.

A hole through a piece is a pocket: a sketch with a circle whose diameter reads a parameter, then Part Design → Create a substractive feature → Pocket (page `PartDesign_Pocket`), Type Through all, with Symmetric to plane ticked so it cuts both ways from a sketch in the middle of the piece. That is how the starter's cable holes are made.

> Screenshot wanted here: the new Body in the tree view with its sketch and pad.

### 3.6 Check the model before importing

Crafter's import lists what it cannot work with, by object, under two headings. Its screen is not built yet (roadmap V1.7); the import already produces the list.

**Objects Crafter cannot use as a piece**, with what to do:

| Crafter says | Means | Do |
| --- | --- | --- |
| link, array, clone, mirror | The object is a copy of another piece, made by a link, a Draft array or clone, or a mirror | Make the piece its own Body, sized by the same parameters, and delete the copy (section 4) |
| compound | Several solids joined into one object | Delete the compound; its pieces stay |
| binder | A live copy of another object's shape, outside any Body | Make it a Body if it is a piece; move it into the Body that uses it if it is reference geometry |
| pattern, several solids | One object holds several separate solids | One Body per piece |
| not a valid solid | The shape is broken | Recompute, and fix the step that fails. Part → Check geometry (page `Part_CheckGeometry`) shows what is wrong with a selected shape |

**Rules the model breaks**, either *blocking* (a size, shape or position in Crafter would be wrong) or a *warning* (it works, but a parameter change, a re-import or the cut list will not do what you expect):

| Crafter says | Severity | Do |
| --- | --- | --- |
| A part has no solid, several solids, or an invalid one | blocking | Fix it in FreeCAD so it is one valid solid |
| The ID is on a step inside a Body | blocking | The ID belongs on the Body |
| A part sits in a moved container | blocking | Take it out of the container (an App::Part or assembly), or set the container's Placement to zero |
| No `Params` sheet | warning | Keep the starter's sheet. A new sheet is named `Spreadsheet` by FreeCAD; label it `Params` |
| A number in `Params` without an alias; an alias without a comment | warning | Add the alias; write the comment |
| A typed number equals a parameter | warning | If it should follow that parameter, replace it with `=Params.<alias>` |
| A Body with no solid yet | warning | Pad its sketch, or delete the Body |
| The unit system is not millimetres | warning | Set the document's unit system to Standard (mm, kg, s, °), in File → Document information… (page `Std_ProjectInfo`) |
| Nothing sits at Z = 0 | warning | Move the whole model so its underside or mounting face is at height zero |

What Crafter does **not** check: whether Z is up; numbers typed inside an expression (`Params.a + 5 mm`); angles; and a piece that is used to cut another object without having an ID (section 4). Those are on you.

### 3.7 Import, confirm, reload

At the first import Crafter lists every solid that looks like a piece and has no ID yet: for the starter model, Base, Upright and Cross arm. Nothing has been written yet. You check the list, put it in the order you want the codes handed out (codes are permanent, so this is the one moment their order can be chosen), and confirm. Crafter then gives each piece its code and writes the codes into the file as `CrafterId` properties, after checking that the file has not changed since the import, on a copy, keeping the old file as a backup (guidelines 7.3). It imports again to confirm.

**Then reload the file in FreeCAD**: close it without saving and open it again. If you save from FreeCAD a copy you had open from before, it overwrites the file without the new IDs. (How FreeCAD behaves when the file changes under it while it is open is spike S6, not yet tested; until it is, close the file in FreeCAD before confirming.)

After that, select a Body: the property editor shows a group "Crafter" with `CrafterId`. Do not edit it. A piece that shows in the list and that you do not want in the plan cannot be dismissed; it shows at every import until it gets a code or you delete it from the model (roadmap V1 D8).

> Screenshot wanted here: a Body's properties with the CrafterId property after the first stamp.

## 4. Do not

| Do not | Why | Instead |
| --- | --- | --- |
| Repeat a piece with a link, a Draft array, a clone or a mirror | Crafter needs every physical piece as a solid of its own with its own ID. A link or array is one object for several pieces, or a piece with no shape of its own, and there is nowhere to put a second ID. Crafter reports it and leaves it out of the plan | One Body per piece, all sized by the same parameters. Place each by its Body's Placement with an expression, for example `2 * Params.pitch` for the third of a row. For a left and right pair, model both. This is more repetition, accepted for V1 (roadmap V1 D2) |
| Make a pattern that gives separate pieces | A Body holding four separate feet is one object for four pieces | Patterns are fine for features within one piece, such as a row of screw holes. A row of separate pieces is one Body each |
| Draw two separate outlines in one sketch and pad them | The Body becomes several solids. FreeCAD's documentation says this is not allowed; FreeCAD 26.3 headless did it without complaint | One outline per sketch for a pad, or one Body per piece |
| Type a number where a parameter exists | A typed number does not follow when the parameter changes, so the model and the cut list drift apart without warning | `=Params.<alias>`. Crafter warns when a typed length equals a parameter |
| Name things and expect Crafter to care | Crafter knows a piece by its `CrafterId` only. Renaming a Body changes nothing in Crafter, and two pieces with the same label are still two pieces | Label freely, for your own reading |
| Hide an object to make Crafter ignore it | Crafter does not look at visibility: a hidden solid is still a solid (guidelines 7.1). Helper shapes used by other objects are ignored anyway | Delete what is not part of the design. Keep old versions in another file |
| Cut a piece's own recess with the piece, when it has no ID | A solid used to cut another is a helper to Crafter, like any cutter, and nothing in the file tells a cutting piece from a cutter. It disappears from the plan without a message (`fixtures/part-as-tool`, the known gap) | Size the recess from the same parameters as the piece, with its own pocket. If you must cut with the piece, make sure it has its ID first |
| Copy a piece with copy and paste or Edit → Duplicate selection after it has an ID | The copy carries the same `CrafterId`. Crafter stops the import and asks which keeps it | Make a new Body. If it happened, Crafter removes the ID from the copy you choose |
| Put pieces in a container (Std Part, an assembly) and move the container | FreeCAD stores each piece where it was before the container moved, so Crafter would put it in the wrong place | Keep Bodies at the top of the tree; place each by its own Placement. Groups (folders in the tree) are fine: they do not move anything |
| Put a `CrafterId` on a sketch, pad or pocket, or edit one by hand | The step's shape lacks every later step and ignores where the Body is placed | Crafter puts IDs on Bodies. Leave them alone |
| Leave loose solids lying around | Every loose solid without an ID is proposed as a piece at every import | Delete it |
| Attach a piece's sketch to a face of another piece | It works for Crafter (tested), but the piece then depends on the other's faces, which can change name when the other is edited, a known FreeCAD weakness | Sketch on the Body's own planes and place the Body by its Placement |

## 5. Words used in this guide

| Word | Meaning |
| --- | --- |
| Alias | The name of a spreadsheet cell, by which expressions read it (`post_height`) |
| Body | A PartDesign container holding the history of one solid. In Crafter, one Body is one piece |
| Constraint | A rule in a sketch: a line is horizontal, two points meet, a length is 40 mm |
| `CrafterId` | The permanent code Crafter writes into the file, on the object that is the piece |
| Expression | A formula in place of a typed number, recalculated on every recompute |
| Helper | A shape that is not a piece: a sketch, a step inside a Body, a cutter |
| Label, name | The label is what the tree view shows and can be changed; the name is fixed when the object is made |
| Pad | A PartDesign step that pushes a sketch's outline out into solid |
| Params | The spreadsheet holding the key dimensions |
| Placement | Where an object sits and how it is turned |
| Pocket | A PartDesign step that cuts a sketch's outline into the solid |
| Recompute | Rebuild every object that depends on what changed (Edit → Refresh, F5) |
| Sketch | A flat drawing of lines and circles on a plane, held by constraints |
| Solid | A closed 3D shape with an inside; one per piece |
| Tip | The step a Body currently ends at; the Body's shape is the Tip's shape |
| Workbench | A set of FreeCAD tools for one kind of work: PartDesign, Spreadsheet, Sketcher |

## 6. Where to read more

The FreeCAD documentation, at `https://wiki.freecad.org/` followed by the page name: `Getting_started`, `PartDesign_Workbench`, `PartDesign_Body`, `Sketcher_Workbench`, `PartDesign_Pad`, `PartDesign_Pocket`, `Spreadsheet_Workbench`, `Spreadsheet_SetAlias`, `Expressions`, `Placement`. The same pages are kept as Markdown in the repository `github.com/FreeCAD/FreeCAD-documentation`, which is where this guide's menu paths were checked.

What Crafter reads from a model, exactly, with the reasons and the known gaps: `packages/bridge/README.md`, the `import` job.
