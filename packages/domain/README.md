# @crafter/domain

What the rules package holds and how its rules decide. Last true on 24 December 2026, after roadmap task V1.3 (reconcile rules).

Pure rules over plain data: today the reconciliation of an import with the plan; later the release gate, the cut list, seasonal movement, the revision diff (guidelines section 8, rule 3).

## May import

Only `@crafter/schema`, for its types and its closed sets: `@crafter/schema/api` (types only) and `@crafter/schema/closed-sets`. Not the database, the server, the bridge, React or any Node API. `pnpm lint` enforces this (`eslint.config.js`, from guidelines section 9).

## `reconcile(plan, findings)` (guidelines 7.4, FR-61)

`src/reconcile.ts`. Plain data in, plain data out.

**In.**

- `plan: PlanPart[]`: every part of the draft, `{ code, sameAsCode, stored }`, where `stored` is the part's geometry when it was last reconciled (the `part_geometry` row), or null.
- `findings: ImportFindings`: what the last import found, `{ parts: FoundPart[], unlinkedSolids: FoundSolid[], duplicateIds: { crafterId, objectNames }[] }`. A `FoundPart` is `PartGeometry` plus `crafterId`, `problems` and the import `hints`; a `FoundSolid` is `{ objectName, label, shapeFingerprint, finishedSize }`.
- `PartGeometry` is `{ objectName, label, shapeFingerprint, placementFingerprint, volumeMm3, centreMm, finishedSize }`, millimetres, model axes; fingerprints and measures are null for an object that is not a solid.

These types are defined here, not taken from the bridge, which this package may not import. The server maps `geometry.json` onto them field by field (`apps/server/src/reconcile.ts`), so fields the bridge adds change nothing here.

**Out**, `Reconciliation` (its Zod schema is `reconciliationSchema` in `@crafter/schema/api`, so the server sends it and the client parses it as is):

- `{ status: 'stopped', duplicateIds }` when any ID is on two or more objects: every such ID, with every object that carries it, sorted. It overrides every other finding. Duplicates come from the bridge's failure and, should a future bridge list them, from repeats within `parts`.
- Otherwise `{ status: 'reconciled', counts, unchanged, shapeChanged, moved, toAdopt, unlinked, missing, identicalGroups }`. Every part in the model, every part in the plan and every unlinked solid is in exactly one of the six lists.

| Case | When | Carries |
| --- | --- | --- |
| `unchanged` | Known code, both fingerprints equal to the stored ones | code, object name and label now |
| `shapeChanged` | Known code, a different shape fingerprint, whatever the placement says | finished size before and after, volume before and after, `centreShift` (distance and unit direction) |
| `moved` | Known code, same shape fingerprint, a different placement fingerprint | `shift` from the stored centre: distance, and direction (null when the centre did not move: turned in place) |
| `toAdopt` | An ID the plan does not know | the hints, problems, finished size, and `hasValidCode`: whether the ID is a part code at all (an empty `CrafterId` is not) |
| `unlinked` | A solid with no ID | `suggestedPartCodes`: missing parts whose stored shape fingerprint is the same (D9); `sameShapeAs`: other unlinked solids of that shape |
| `missing` | A code in the plan that is not in the model | object name and label when last reconciled, `suggestedSolids` (D9) |

`identicalGroups` (guidelines 6.4): parts in the model with valid part codes and equal shape fingerprints, two or more, in code order; `isConfirmed` when every member is in the plan and all lead to one part through `sameAsCode`. A proposal, not a case: a part in a group is also in one of the six lists.

**The rules guidelines 7.4 did not state**, as roadmap V1 decided them: an ID unknown to the plan is "to adopt"; a different shape fingerprint is "shape changed" whatever the placement says, the same shape with a different placement "moved"; reshaped and moved is reshaped, with the centre shift as a figure (the placement fingerprint is built from the centre and the box, so it changes whenever the shape does). A suggestion is only a suggestion: a mirror image has the same fingerprint, and a missing part may match several solids equally; the rules list every match and choose none. An unlinked solid is listed at every import (D8). A part with no solid then and now (both fingerprints null) is unchanged; one that lost its solid is shape changed with no size after.

Also exported: `compareCodes` (by prefix, then number: `P-999` before `P-1000`), `isPartCode`, `shiftBetween`.

## Tests

`src/reconcile.test.ts`, pure data: each case where it applies and where it just does not (same shape moved; turned in place; reshaped in place; reshaped and moved; a part that lost its solid; a mirror-image match offered only as a suggestion; a missing part with two equally matching solids; no suggestion for a different shape or a part that is present; an empty plan; an empty model; the stop with several IDs, with repeats among the parts, and its absence when every ID is on one object; IDs that are not part codes; groups proposed, confirmed, unconfirmed, and absent), a mixed import with one of each, and code order. The same rules against the real fixtures are tested in `apps/server/src/freecad.test.ts`.

## Commands

Run from the repository root; they cover every workspace.

```
pnpm lint
pnpm typecheck
pnpm test
```

To run only this workspace's tests: `pnpm test:unit --project domain`.
