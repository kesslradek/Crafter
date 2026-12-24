# Crafter: functional requirements

Dec 23, 2026 · @Radek

**A plan is complete when every craftsman involved, without ever speaking to the designer, can do their part and hand the piece on without asking a question or guessing a dimension.**

Drawings alone don’t meet that test. The builders also need decisions that usually stay in the designer’s head: which parts are cut to fit, how joints should fit, where wood may move, how the cable runs, and what counts as finished.

Crafter is a tool that captures those decisions, gives each trade its own layer of the plan, and refuses to release a plan while anything is missing. It has one user and is described below in 59 requirements.

Assumptions, to correct if wrong:

- The product is a wooden light fitting, made one at a time or in small batches.
- You are the only user, and you do the design and woodwork. Other craftsmen, such as an electrician, work from a pack you give them and may know nothing about woodworking.
- All dimensions are in millimetres.
- The 3D model is the master for geometry. Drawings and lists come from it.

## What the builder needs at each stage

Each stage of the build asks a different question, and the plan has to answer it at that moment.

| Stage | Question the plan must answer | Information needed |
| --- | --- | --- |
| Understand | What am I making? | Overall views and size, intended use, tools required, exploded view |
| Buy | What do I order? | Materials with grade and quantity, hardware with part numbers, allowed substitutes |
| Cut | How big is each part? | Part ID, quantity, finished thickness × width × length, rough size, grain direction |
| Shape and join | What does this part look like? | One drawing per machined part, joint dimensions and fit, templates for curves |
| Wire | Where does the electricity go? | Wiring diagram, cable route, driver location, heat clearances |
| Assemble | In what order? | Numbered steps, dry fits, glue-up sequence, points where access closes |
| Finish | Which surfaces get what? | Product, coats, masked areas, timing relative to wiring |
| Check | Is it right? | Critical dimensions with tolerances, stability and electrical checks |

The woodworking rows follow [Sawdust Sessions’ guide to reading plans](https://sawdustsessions.com/guides/how-to-read-woodworking-plans/) and [Woodcraft’s cut list guide](https://www.woodcraft.com/blogs/shop-knowledge-guides/a-pro-s-guide-to-cut-lists). Part numbers, cable routes and approvals follow [ChiuChiu’s production drawing checklist](https://chiuchiufurniture.com/blogs/chiu-blog/from-design-intent-to-production-ready-furniture). The rest is design judgement for lamps.

### Where plans fail

- **Views and lists disagree.** One builder reported [nine errors in a published chair plan](https://finewoodworking.com/forum/rodel-ac-side-chair-plan-errors). They included a stretcher drawn at two thicknesses and dowels left out of the drawing.
- **Angled parts are listed too short.** Three of those nine errors put a wrong length in the cut list because the part was tilted or splayed.
- **Every part is treated as pre-cuttable.** Woodcraft’s guide cuts face frames and backs to the assembled case, not to the plan’s number.
- **Wood movement is ignored.** Fine Woodworking calculates [almost one inch of movement](https://www.finewoodworking.com/2026/10/02/wood-moves-but-how-much) across a 36-inch flatsawn white oak top between 13.6% and 6.2% moisture content. The same rate gives about 3.6 mm on a 140 mm board.
- **Joints are shown but not explained.** The builder sees where parts meet, but not the depth, fit or fastener.

## What the system stores

The plan is a set of linked records, not a folder of files. Those links let the system find a part with no material, or a joint that no step ever makes.

*Diagram: Every build points to one frozen revision of the plan (Plan data model · design, revision, build and issue)*

Design · The idea: code, name, intent, sketches, renders, photos\
has many\
Revision · The complete plan at one moment, linked to one 3D model file. Locked once released.\
Parts · ID, quantity, finished size · Material and grain direction · Cut to size or cut to fit\
Joints · The parts being joined · Type, dimensions and fit · Glue, fastener or free to move\
Materials and hardware · Timber, fittings, finish · LED, driver, cable · Part number and supplier\
Drawings · Overall and exploded views · One sheet per machined part · Wiring diagram, templates\
Steps · Order of work · Parts, joints, tools used · Points to stop and check\
Checks · Critical dimensions · Tolerance or pass condition · Stability, heat, electrical\
Trades and layers · Who is responsible for what · One layer and pack per trade · Handovers between trades\
Placeholders · What is not decided yet · Reserved space and limits · Open, reserved or resolved\
Notes · Pinned to any item above · Instruction, warning, question, · decision or remark\
used by, once released\
Build · One physical piece: measured sizes, photos, · hours, check results, serial number\
Issue · A question, error or improvement found while · building, tied to a part, joint or step\
fixed in the next revision

A design can have many revisions, but each build uses exactly one. The fifth lamp can differ from the first without overwriting how the first was made.

## Working across trades

A standing lamp is one object with several plans inside it. Each craftsman needs their own plan in full, plus only the parts of the others that touch their work.

### Layers

Crafter keeps one shared model and gives each trade its own layer on top. You edit every layer. The other craftsmen only read their packs, and you enter any corrections they give you.

| Layer | Who works from it | Contents for a standing lamp |
| --- | --- | --- |
| Shared base | Everyone | Outline, part IDs, reference faces, critical dimensions |
| Wood | You | Planks, joints, grain, cable channels and recesses |
| Electrical | Electrician | Circuit, cable, driver, LED, terminals, electrical tests |
| Stone and metal | Stone or metal worker | Base, weights, inserts, brackets |
| Finish | You | Products and coats by surface, areas to mask |
| Safety | Everyone | Warnings, keep-clear zones, stop points |

Every layer can hold geometry, dimensions, symbols, placeholders and notes. The safety layer can never be hidden.

If someone else does the finishing, or you make the base yourself, only the pack changes. The layers stay the same.

### Placeholders

A placeholder marks something needed but not yet decided. It lets you design the wood before the driver is chosen, without forgetting the gap.

*Diagram: A placeholder stays open until the real driver fits (Placeholder flow · driver recess in a standing lamp)*

Reserve the space · Largest size, access, · heat, cable entry\
Add the recess · Check strength, grain, · joints and wall left\
Choose the driver · With the electrician: · size and heat data\
Crafter checks fit · Fits: resolved\
too big: reopened

Building design uses the same idea. The IFC standard has a [provision for voids](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcVirtualElement.html), a reserved volume that later becomes a real opening.

### Notes

A note explains or asks; it never carries the only copy of a dimension. If a note changes what gets built, the change goes into the plan itself.

Crafter needs five kinds: instruction, warning, question, decision and remark. Questions follow the pattern of [building-model issue topics](https://developer.trimble.com/docs/connect/topics), which carry a status and an assignee and can link to objects in the model.

## What Crafter edits

Crafter edits everything about a plan except its 3D geometry, which stays in FreeCAD.

| Edited in Crafter | Edited in FreeCAD |
| --- | --- |
| Materials, finishes, joint details, fit and tolerances | Part shapes and positions |
| Build steps, checks and handovers | Joints, recesses and cable channels cut into the model |
| Layers and saved views | New parts |
| Placeholders, including simple boxes for reserved space | The final recess that replaces a placeholder |
| Notes pinned to the model or a drawing | Detailed part drawings |

Key dimensions are the one overlap. Crafter can change a value such as plank length, and FreeCAD recalculates the model in the background.

### Selecting a part

The 3D model is the main way into the plan. Clicking a piece highlights it, dims the rest and opens a panel with two things:

- **Preview:** the piece on its own, which can be rotated and zoomed separately from the lamp.
- **Specifications:** ID, quantity, finished and rough size, material, grain direction, finish, joints, build steps, placeholders and notes.

## Functional requirements

46 requirements are Must: without them someone has to guess, or the finished lamp can’t be checked or safely sold. The other 13 save time or waste. The numbers FR-36 and FR-40 are not used.

### Plan identity and intent

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-01 | Print design code, revision, issue date, author, units and sheet number on every sheet | Must | A loose printed sheet can be traced to one revision |
| FR-02 | Record overall size, weight, intended use, room conditions, and the tools and skills needed | Must | The size of the job is clear from this page alone |
| FR-03 | Hold key dimensions as named parameters, such as plank length | Should | Changing one value updates the model, cut list and drawings |

### Parts and drawings

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-04 | Give each part one ID, used in the model, drawings, cut list and steps | Must | No ID appears in one place and is missing from another |
| FR-05 | Generate a cut list with quantity, finished T × W × L, rough size, material, grain direction and target moisture content | Must | Sizes come from the model, and tilted parts are measured along their own length |
| FR-06 | Mark each dimension as cut to size or cut to fit, and name the part or opening it is fitted to | Must | Every cut-to-fit part shows a nominal size and a reference |
| FR-07 | Provide a drawing for every part that needs more than straight cuts, dimensioned from marked reference faces | Must | The part can be made from its own sheet alone |
| FR-08 | Provide front, side, top, section and exploded views | Must | Every part ID is visible in at least one view |
| FR-09 | Export full-size templates for curves, with a 100 mm check bar | Should | The printed bar measures 100 mm |
| FR-10 | Describe natural pieces, such as hollow logs, by minimum and maximum size, required flat or bored areas, and photos | Must | The builder can accept or reject a log using the plan |

### Joints, movement and tolerances

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-11 | Record each joint’s parts, type, dimensions, fit, and glue or fastener | Must | Every place where parts meet has a joint record, or is marked as contact only |
| FR-12 | Calculate seasonal movement for each solid-wood part and show how the design allows for it | Must | Species, width, moisture range and resulting gap are stated |
| FR-13 | State a general tolerance, plus tighter ones for critical dimensions | Must | Every critical dimension has a limit that can be measured |

### Materials and purchasing

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-14 | List all timber, hardware, glue, finish and electrical items with specification, quantity, supplier and part number | Must | Everything can be ordered from the list alone |
| FR-15 | Record approved substitutes and what each one changes | Should | A swapped driver or fitting shows which parts it affects |
| FR-16 | Calculate stock to buy, including waste, with a cutting layout | Should | Every part is placed on a listed board |

### Electrical and heat

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-17 | Provide a wiring diagram with voltage, power, driver, protection class and connection types | Must | A qualified person can wire and test the lamp from it |
| FR-18 | Show the cable route, channel sizes, cord anchorage, and access to the driver and light source | Must | The cable can be fitted, and the driver replaced, without damaging the wood |
| FR-19 | State heat limits, clearances and ventilation around the LED and driver | Must | A temperature test of the finished design is recorded |
| FR-20 | Collect the compliance file for each design revision: description, drawings, circuit diagrams, standards used, calculations and test reports | Must | The file can be exported complete before a lamp is sold |

### Building instructions

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-21 | List numbered steps with a picture, and the parts, joints and tools each one uses | Must | Every part and joint is used in at least one step |
| FR-22 | Describe jigs and machine set-ups, with dimensions | Should | Repeat parts come out the same in a later batch |
| FR-23 | Plan each glue-up: dry fit, order, clamps and working time | Should | The sequence fits within the glue’s working time |
| FR-24 | Specify finish by surface: product, coats, sanding grit and areas to mask | Must | Every surface has a finish, or is marked as left bare |

### Checking, building and revising

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-25 | Generate a check sheet covering critical dimensions, stability, heat and electrical tests | Must | Each check has a pass condition, a result and a date |
| FR-26 | Record each build: revision used, measured sizes, photos, hours and changes made | Must | Any lamp can be traced to its plan and its test results |
| FR-27 | Record an issue against a part, joint or step, from the workshop | Must | Open issues are visible when the next revision starts |
| FR-28 | Lock a revision on release, and show what changed between revisions | Must | A released plan can’t be edited, only superseded |
| FR-29 | Produce one printable PDF and an offline phone view | Must | The whole build can be done without a connection |
| FR-30 | Export the model as STEP, flat parts as DXF, and lists as CSV | Should | Files open in another CAD program or spreadsheet |

### Trades and handovers

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-31 | List the trades a design needs, and give every part, joint and step one responsible trade | Must | Nothing in the plan has no owner, or two |
| FR-32 | State the qualification a step needs, and record who did it | Must | The electrical test record names the qualified person |
| FR-33 | Produce a PDF pack for each trade: its own layer in full, plus the shared base, safety layer and the points where it meets other trades | Must | An electrician can price and do the work from the electrical pack alone |
| FR-34 | Use each trade’s own symbols and terms, with a legend for the others | Should | The circuit uses standard electrical symbols, and you can look each one up |
| FR-35 | Define each handover: the state the piece must be in when it leaves you and when it comes back | Must | Each handover has a short checklist and a photo |

### Layers

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-37 | Put every object on one trade layer, and tag it as geometry, dimension, symbol, placeholder or note | Must | Electrical dimensions can be shown without joinery dimensions |
| FR-38 | Show, hide, dim, isolate and lock layers, and save the result as a view | Must | One action shows the wiring with the wood dimmed behind it |
| FR-39 | Build all layers on one shared model | Must | Moving a plank moves it in every trade’s view |
| FR-41 | Detect physical clashes between layers, including keep-clear zones | Must | A cable route through a tenon, or a screw into a channel, is reported |
| FR-42 | Flag items on other layers that a change may affect | Should | Thinning a plank flags the driver recess in it for rechecking |
| FR-43 | Always show the safety layer, and print which layers are hidden | Must | No view or printed sheet can omit a warning unnoticed |

### Placeholders

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-44 | Place a placeholder on any layer for a component, space, dimension, picture or decision, and name the step that needs it | Must | Every placeholder names its step and looks different from finished content |
| FR-45 | Let a space placeholder hold its largest size, access side, cable entry, heat output and keep-clear zone | Must | The recess can be designed before the product is chosen |
| FR-46 | Track each placeholder as open, reserved or resolved | Must | One list shows everything still undecided in a design |
| FR-47 | Replace a placeholder with the real item, then check that it fits | Must | A driver larger than its reserved space reopens the placeholder |
| FR-48 | Keep a library of reusable components and placeholders | Should | A driver used before brings its size, clearances and wiring with it |

Some choices are best left to the builder, such as matching the grain. Those placeholders can stay in a released plan if they are marked builder’s choice and state the limits.

### Notes

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-49 | Pin a note to a part, joint, dimension, step, placeholder or spot on a view | Must | The note moves with its target and appears wherever the target does |
| FR-50 | Give each note a kind and the trades it is meant for | Must | Each pack prints the instructions and warnings meant for that trade |
| FR-51 | Keep each question open until answered, and record who to ask | Must | The answer is recorded as a decision and linked to any change it caused |
| FR-52 | Add notes from a phone as text, photo, sketch or voice | Should | A note can be added in the workshop without a connection |
| FR-53 | Carry notes into the next revision, and flag any whose target was removed | Must | No note disappears without being closed |

### Viewer and editing

| ID | The system shall… | Priority | Accepted when |
| --- | --- | --- | --- |
| FR-54 | Show the FreeCAD model in a 3D viewer with rotate, zoom, section and exploded views | Must | The viewer matches the last saved FreeCAD file |
| FR-55 | Highlight a part when it is clicked, and dim the others | Must | Selecting a part in the model, cut list or a build step highlights it in all three |
| FR-56 | Open a panel for the selected part with its own rotatable preview and its full specifications | Must | Everything recorded about the part can be read, and its non-geometry details edited, without leaving the model |
| FR-57 | From a selected part, highlight identical parts and the parts it joins | Should | Clicking one plank can show all matching planks, or everything fixed to it |
| FR-58 | Store a permanent ID for each part in the FreeCAD file | Must | Renaming or reshaping a part in FreeCAD keeps its details attached |
| FR-59 | Change key dimensions in Crafter and recalculate the model through FreeCAD | Should | The new model appears, or the old one stays with a clear error |
| FR-60 | Edit all non-geometry plan content in Crafter | Must | FreeCAD is needed only to change shapes and part drawings |
| FR-61 | Reload the model after it changes in FreeCAD, and list added, changed and removed parts | Must | Details of a removed part are kept until they are reassigned or deleted |

FR-20 follows the [Low Voltage Directive file contents listed by Compliance Gate](https://www.compliancegate.com/eu-electronic-products-technical-documentation/). For FR-01, [ISO 7200](https://cdn.standards.iteh.ai/samples/35446/ada1fb53a4c24991b955ed8061f2d394/ISO-7200-2004.pdf) requires owner, identification number, issue date and sheet number among the identifying fields.

## Release gate

A revision can be used in the workshop only after it passes all 13 checks. The system can run the first eight itself. The last five need a person.

| Check | Who | Release is blocked if |
| --- | --- | --- |
| IDs match | System | A part is missing from the model, cut list, drawings or steps |
| Sizes match | System | A cut list size differs from the model |
| Parts don’t collide | System | Two parts overlap where no joint is recorded |
| Records are complete | System | A part has no material, a joint has no fit, or a surface has no finish |
| Everything is used | System | A part, joint or hardware item appears in no step |
| Layers don’t clash | System | One trade’s item, or its keep-clear zone, runs into another trade’s work |
| Placeholders are closed | System | One is neither resolved nor marked builder’s choice with limits |
| Questions are answered | System | A question note is still open |
| Dimensions are sufficient | You | A part can’t be drawn again from its sheet alone |
| Order works | You | A step needs access that an earlier step closed off |
| Movement is allowed for | You | A wide board is fixed rigidly across its grain |
| Electrical design is safe | Qualified person | Wiring, heat, earthing or cord anchorage has not been approved |
| Packs stand alone | You | A pack relies on something shown only in another trade’s layer |

The final proof is a blind build: you work only from the released plan, and the electrician only from the electrical pack. Every question or guess is a defect in the plan. For a costly design, build only the hardest joint and the wiring channel first.

## Suggested delivery order

1. **Prove the content with one lamp.** Fill in the content behind every Must by hand, using FreeCAD, a spreadsheet and PDFs. Use a standing lamp and a real electrician, so the electrical pack is tested too. This shows which fields matter before any software is written.
2. **Connect the records.** First test permanent part IDs (FR-58), because everything else depends on them. Then build the viewer and editor: FR-54 to FR-56, FR-60 and FR-61. Follow with FR-01, FR-04 to FR-08, FR-11, FR-14, FR-21 and FR-26 to FR-29. Add the basics for several trades: FR-31, FR-33, FR-37 to FR-39, FR-44 and FR-49 to FR-51. Include the system checks in the release gate, except layer clashes.
3. **Add safety and calculation.** Build FR-10, FR-12, FR-13, FR-17 to FR-20, FR-24 and FR-25. Then add the rest for other trades: FR-32, FR-35, FR-41, FR-43, FR-45 to FR-47 and FR-53. Until then, keep these records by hand for every lamp.
4. **Save time.** Add the Should requirements, starting with parameters (FR-03) and stock layout (FR-16).

FR-02 is a single page, so it can be added at any point.

The legal points here are a starting list, not advice. Confirm the applicable directives and standards with a test laboratory before selling.
