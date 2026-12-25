# @crafter/domain

What the rules package holds and how its rules decide. Last true on 24 December 2026, after roadmap tasks V1.3 (reconcile rules) and the rules of V1.9 and V1.10 (the part's record, identical parts, the cut list).

Pure rules over plain data: the reconciliation of an import with the plan, a part's record, identical-part groups and the cut list; later the release gate, seasonal movement, the revision diff (guidelines section 8, rule 3).

## May import

Only `@crafter/schema`, for its types and its closed sets: `@crafter/schema/api` (types, and the closed set `partCompletenessReasons`; Zod only, no database) and `@crafter/schema/closed-sets`. Not the database, the server, the bridge, React or any Node API. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## `reconcile(plan, findings)` (guidelines 7.4, FR-61)

`src/reconcile.ts`. Plain data in, plain data out.

**In.**

- `plan: PlanPart[]`: every part of the draft, `{ code, sameAsCode, stored }`, where `stored` is the part's geometry when it was last reconciled (the `part_geometry` row), or null.
- `findings: ImportFindings`: what the last import found, `{ parts: FoundPart[], unlinkedSolids: FoundSolid[], duplicateIds: { crafterId, objectNames }[] }`. A `FoundPart` is `PartGeometry` plus `crafterId`, `problems` and the import `hints`; a `FoundSolid` is `{ objectName, label, typeId, shapeFingerprint, finishedSize }`.
- `PartGeometry` is `{ objectName, label, shapeFingerprint, placementFingerprint, volumeMm3, centreMm, finishedSize }`, millimetres, model axes; fingerprints and measures are null for an object that is not a solid.

These types are defined here, not taken from the bridge, which this package may not import. The server maps `geometry.json` onto them field by field (`apps/server/src/reconcile.ts`), so fields the bridge adds change nothing here.

**Out**, `Reconciliation` (its Zod schema is `reconciliationSchema` in `@crafter/schema/api`, so the server sends it and the client parses it as is):

- `{ status: 'stopped', duplicateIds }` when any ID is on two or more objects: every such ID, with every object that carries it, sorted. It overrides every other finding. Duplicates come from the bridge's failure and, should a future bridge list them, from repeats within `parts`.
- Otherwise `{ status: 'reconciled', counts, unchanged, shapeChanged, moved, toAdopt, unlinked, missing, identicalGroups }`. Every part in the model, every part in the plan and every unlinked solid is in exactly one of the six lists.

| Case | When | Carries |
| --- | --- | --- |
| `unchanged` | Known code, both fingerprints equal to the stored ones | code, object name and label now, and the finished size now (for a person to recognise it) |
| `shapeChanged` | Known code, a different shape fingerprint, whatever the placement says | finished size before and after, volume before and after, `centreShift` (distance and unit direction) |
| `moved` | Known code, same shape fingerprint, a different placement fingerprint | `shift` from the stored centre: distance, and direction (null when the centre did not move: turned in place); the finished size now |
| `toAdopt` | An ID the plan does not know | the hints, problems, finished size, and `hasValidCode`: whether the ID is a part code at all (an empty `CrafterId` is not) |
| `unlinked` | A solid with no ID | FreeCAD's `typeId` (`Part::Box`, for a person, never identity); `suggestedPartCodes`: missing parts whose stored shape fingerprint is the same (D9); `sameShapeAs`: other unlinked solids of that shape |
| `missing` | A code in the plan that is not in the model | object name, label and finished size when last reconciled (`lastFinishedSize`), `suggestedSolids` (D9) |

`identicalGroups` (guidelines 6.4): parts in the model with valid part codes and equal shape fingerprints, two or more, in code order; `isConfirmed` when every member is in the plan and all lead to one part through `sameAsCode`. A proposal, not a case: a part in a group is also in one of the six lists.

**The rules guidelines 7.4 did not state**, as roadmap V1 decided them: an ID unknown to the plan is "to adopt"; a different shape fingerprint is "shape changed" whatever the placement says, the same shape with a different placement "moved"; reshaped and moved is reshaped, with the centre shift as a figure (the placement fingerprint is built from the centre and the box, so it changes whenever the shape does). A suggestion is only a suggestion: a mirror image has the same fingerprint, and a missing part may match several solids equally; the rules list every match and choose none. An unlinked solid is listed at every import (D8). A part with no solid then and now (both fingerprints null) is unchanged; one that lost its solid is shape changed with no size after.

Also exported: `compareCodes` (by prefix, then number: `P-999` before `P-1000`), `isPartCode`, `shiftBetween`.

## The part's record (`src/part-record.ts`, roadmap V1.9; FR-04, FR-05, FR-56; D14, D16, D17)

**In.** `PartRecord`: the owner's record of a part that leads or stands alone (`kind`, `material` as `{ code, name, isWood }`, `grainDirection` as a unit vector in model axes or null, `roughSize` as thickness × width × length or null, `lengthParameterName`, `typedLengthMm`). `ModelFacts`: what the last import measured (`finishedSize` with its three directions, `volumeMm3`, `shapeFingerprint`), or null for a part not in it. `ModelParameter[]`: the parameters of the last import with their units.

**`resolvePart(record, model, parameters)`** gives `ResolvedPart` (`resolvedPartSchema` in `@crafter/schema/api`): `hasGrainAndRoughSize`, `grain`, `dimensions`, `roughSize`, `lengthSource`, `ignoredValues`, `missing`, `isComplete`. For a follower, pass its leader's record and the leader's model facts: a follower has no record of its own.

| Rule | Where it applies | Where it just does not |
| --- | --- | --- |
| **D16.** Grain and rough size apply only to a made part whose material is a wood (`material.isWood`, a seeded wood). Elsewhere `grain` is `not-applicable` (`not-made`, `not-wood`), `roughSize` is `not-applicable`, and a stored value is listed in `ignoredValues`, never deleted. A made part with no material yet is `material-unknown` for both | A made oak part | Aluminium, a bought oak part |
| **D17.** With no choice made, the longest side is the grain (`default`) only when it is at least twice the next (`trustedGrainRatio`); otherwise `to-choose`, and the part misses `grain-not-chosen` | A ring segment, 473.4 against 60 mm | The canopy, 230.9 against 200 mm. Exactly twice is enough |
| **The stored direction is matched by parallelism**: the current axis whose angle to it is at most `grainMatchToleranceDeg` (1°), either sign (`matchDirection`). So it survives an import that reorders or resizes the sizes; when no axis matches it is `to-choose-again`, the part misses `grain-to-choose-again`, and the stored value is kept until the owner chooses | Sizes reordered (the 45 mm side grown to 70 mm); half a degree off | Two degrees off; a part turned by 15° |
| **Length, width, thickness.** `measured`: the length is the size along the grain (`lengthAlong: 'grain'`), even when it is shorter than the width; the thickness is the smaller of the other two. Where grain does not apply, the longest side is the length (`lengthAlong: 'longest'`). Grain applies but is not known: `unordered`, the three sizes smallest to largest, no length named | The canopy with its grain chosen along 200 mm: 30 × 230.9 × 200 | The canopy unchosen: 30, 200, 230.9 |
| **D14.** A part whose solid fills less than `boxFillThreshold` (0.1) of its finished box (`boxFillRatio`, volume over the product of the three sizes) is a band, ring or bent strip: `isBoxTheSize` false. Its length comes from the parameter named in the record (`length-only`, `source: 'parameter'`, read again at every import), else the typed length (`source: 'typed'`); with neither it is `no-length` and misses `no-length`; a named parameter gone from the model or not in mm misses `length-parameter-missing`. A wood part of this kind has its grain `along-length`. On a part whose box is its size a stored length source is ignored | The LED strip: 0.0075 | A ring segment 0.74, a U-profile 0.36, a cable 0.79 |

`missing` (`partCompletenessReasons`, in that order) is filled only for a part on the cut list (kind made) or with no kind; a bought or natural part needs nothing in V1. A rough size not entered is not missing; one smaller than the finished size now misses `rough-size-too-small`. `kind-not-set` is in the set so the rules are total; the schema gives every part that is not a follower a kind, so the server never produces it.

**Validating an edit**, each a typed result: `checkGrainDirection` (only on a made wood part whose box is its size, only to one of the three current directions, and the current axis is what is stored; null clears), `checkRoughSize` (only on a made wood part; refused while the grain is not known, `grain-not-determined`; refused smaller than the finished size in any direction by more than 0.001 mm, with every such direction and both figures; equal is allowed; null clears), `checkLengthSource` (`box` clears both; a parameter or a typed length only where the box is not the size, `box-is-its-size`; the parameter must exist, `parameter-not-found`, and be in mm, `parameter-not-a-length`). Also exported: `transferGrainDirection` (a direction carried to a congruent part by size index), `roughSizeConflicts`, `orderedReasons`, `unitVector`.

## Identical parts (`src/identical-groups.ts`, guidelines 6.4, D22)

`GroupMember`: `{ code, sameAsCode, isStandingAlone, shapeFingerprint }` (fingerprint of the last import; null when missing or not a solid).

- `proposeIdenticalGroups(members)`: equal fingerprints among parts that are not followers, lead no group and are not standing alone; two or more make a new group (`joinsLeaderCode: null`); one or more with the fingerprint of a confirmed group's leader are proposed to join it. In order of the first code.
- `planConfirmGroup(members, codes)`: every part known (`part-not-found`), one shared known fingerprint (`not-identical`, with the odd ones), none following another group and at most one leading one (`already-grouped`). The leader is the one that already leads, else the lowest code. A part standing alone may be grouped by the owner.
- `planSplit(members, code)` (D22): a follower leaves with a copy of its leader's record; when the leader leaves, the next member by code leads and takes the record. The part leaving stands alone. `not-grouped` for a part in no group.
- `planSuccession(members, leaderCode)`: the next member by code leads; for a deleted leader.
- `planLayerChange(members, code)` (FR-31, FR-37): which parts a change of layer moves. A follower is on its leader's layer and has none of its own to set (`part-is-follower`, with the leader); a leader moves with all its followers, in code order; a part in no group, or split out of one, moves alone.
- `followersByLeader(members)`.

## The cut list (`src/cut-list.ts`, roadmap V1.10; FR-05, D13, D18, D21, D25)

`buildCutList({ parts, parameters, targetMoistureContentPct })`: each `CutListPart` is `{ code, name, sameAsCode, record (null for a follower), model }`. Out: `CutList` (`cutListSchema` in `@crafter/schema/api`).

- **D13.** A part of kind made is on the list, whatever the stock; bought and natural parts are in `notOnList`, once per identical group, with their kind and box. `counts.onListPartCount + counts.notOnListPartCount = counts.partCount`.
- **One row per identical group** (leader and followers), with its quantity and the leader's record and sizes (`resolvePart`). Its `name` is the group's (`groupName`, `src/group-name.ts`): the words of the leader's name that every member's name has, whole words, case ignored, in the leader's order ("LED profile 1" to "LED profile 6" give "LED profile"; capitalised when they do not start the leader's name: "Left leg", "Right leg" give "Leg"); when they share none, the leader's name with a count ("Ring segment 2 and 4 more"). A part alone keeps its own name. The same for a group not on the list. `codesLabel` is `single`, a `range` when there are three or more codes, all consecutive and all in the row, otherwise a `list` (two consecutive codes are listed, not a range).
- **Completeness** per row: the leader's `missing`, plus `no-geometry` for a member with no measured size and `group-shapes-differ` for a member whose fingerprint is not the leader's.
- **D25.** `sameSizeOtherShapeAs`: identical groups of two or more whose box (rounded to 0.001 mm, as the fingerprint rounds it) equals the row's and whose fingerprint differs: the ring segment with the cable hole against P-002 to P-006.
- **Order.** Woods first, by name, then by thickness rounded to 0.1 mm, thickest first (rows with no thickness last); then other materials by name; then the rows with no material (heading `no-material`). Rows in a group: by width, narrowest first; then length, longest first; then code. Unknown sizes sort last. Before the grain is known a row sorts and groups by its sizes smallest to largest.
- **D21.** `targetMoistureContentPct` once. While it is null and a wood is on the list, `listReasons` holds `moisture-content-not-set` and the list is not complete; it does not make a row incomplete.
- `incompleteReasons`: how many rows miss each reason. `isComplete`: no incomplete row and no list reason. An incomplete list may be printed (D18); the data says which rows and why.

## Tests

`src/group-name.test.ts` (shared words, whole words and case, capitals, nothing shared, one member); `src/part-record.test.ts`, `src/identical-groups.test.ts` and `src/cut-list.test.ts`, on plain data shaped like the hex pendant: each rule above where it applies and where it just does not, as the tables say. The same rules against real imports are tested in `apps/server/src/part-records.test.ts`.

`src/reconcile.test.ts`, pure data: each case where it applies and where it just does not (same shape moved; turned in place; reshaped in place; reshaped and moved; a part that lost its solid; a mirror-image match offered only as a suggestion; a missing part with two equally matching solids; no suggestion for a different shape or a part that is present; an empty plan; an empty model; the stop with several IDs, with repeats among the parts, and its absence when every ID is on one object; IDs that are not part codes; groups proposed, confirmed, unconfirmed, and absent), a mixed import with one of each, and code order. The same rules against the real fixtures are tested in `apps/server/src/freecad.test.ts`.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project domain`.
