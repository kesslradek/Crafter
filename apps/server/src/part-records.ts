/**
 * Parts as the model view, the part panel and the cut list read them, and the commands that edit a
 * part's record (roadmap V1.8 to V1.10; FR-04, FR-05, FR-56, FR-60; D12 to D17, D22, D25).
 *
 * The rules are `@crafter/domain`'s (`resolvePart`, the identical-group rules, `buildCutList`).
 * This module gathers their input: the draft's parts with their records (`part`), the last import
 * (`derived/geometry.json`, through `loadReconcileInput`) and its parameters (`parameter`). Nothing
 * here is stored that can be worked out: the cut list, completeness and proposals are computed on
 * every read (guidelines 8, rule 5).
 *
 * Every read and command needs the last import of the draft's model in `derived/` and refuses when
 * there is none (`no-model`, `not-imported`) or it stopped on duplicated IDs (`import-stopped`).
 * A model changed in FreeCAD since that import is fine: the facts are the last import's, and the
 * answer's `modelState` says so (the design's H3 board: "your record can still be edited").
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { glbFileName, type Geometry } from '@crafter/bridge';
import {
  buildCutList,
  checkGrainDirection,
  compareCodes,
  checkLengthSource,
  checkRoughSize,
  followersByLeader,
  planConfirmGroup,
  planLayerChange,
  planSplit,
  planSuccession,
  proposeIdenticalGroups,
  reconcile,
  resolvePart,
  transferGrainDirection,
  type CutListPart,
  type GroupMember,
  type ModelFacts,
  type ModelParameter,
  type PartRecord,
} from '@crafter/domain';
import {
  and,
  asc,
  eq,
  inArray,
  layer,
  material,
  parameter,
  part,
  partGeometry,
  planObject,
  type CrafterWriter,
  type Library,
} from '@crafter/schema';
import type {
  ConfirmIdenticalGroupResponse,
  CutList,
  CutListResponse,
  DesignPartsResponse,
  FinishedSize,
  MaterialRef,
  PartModelState,
  PartRecordResponse,
  Reconciliation,
  RoughSize,
  SplitFromIdenticalGroupResponse,
} from '@crafter/schema/api';
import { designPaths } from './design-files.ts';
import {
  failure,
  requireDesign,
  requireDraft,
  type DesignRow,
  type Failure,
  type RevisionRow,
} from './designs.ts';
import { designBusy } from './model-import.ts';
import { parameterValueOf } from './parameter-values.ts';
import { loadReconcileInput, type ReconcileInput } from './reconcile.ts';

type GeometryPart = Geometry['parts'][number];
type PartRow = typeof part.$inferSelect;
type GeometryRow = typeof partGeometry.$inferSelect;
type Reconciled = Extract<Reconciliation, { status: 'reconciled' }>;

/** A part of the draft with what Crafter holds about it. */
export interface PlanPartRow {
  readonly id: string;
  readonly code: string;
  /** The part's own `plan_object.layer_id` and its code. A follower reads its leader's: `layerOf`. */
  readonly layerId: string;
  readonly layerCode: string;
  readonly part: PartRow;
  readonly stored: GeometryRow | null;
}

/** The draft's parts with their records and what one import found of them. */
export interface PartsView {
  readonly parts: readonly PlanPartRow[];
  readonly byCode: ReadonlyMap<string, PlanPartRow>;
  readonly byId: ReadonlyMap<string, PlanPartRow>;
  readonly materials: ReadonlyMap<string, MaterialRef>;
  readonly found: ReadonlyMap<string, GeometryPart>;
}

/** The parts of a revision against one import's geometry. */
export function partsView(db: CrafterWriter, revisionId: string, geometry: Geometry): PartsView {
  const parts = planPartRows(db, revisionId);
  return {
    parts,
    byCode: new Map(parts.map((row) => [row.code, row])),
    byId: new Map(parts.map((row) => [row.id, row])),
    materials: new Map(
      db
        .select()
        .from(material)
        .all()
        .map((row) => [row.id, materialRefOf(row)]),
    ),
    found: new Map(geometry.parts.map((p) => [p.crafterId, p])),
  };
}

/** Everything the reads and commands of this module work from, for one design's draft. */
export interface PlanState extends PartsView {
  readonly design: DesignRow;
  readonly draft: RevisionRow;
  readonly input: ReconcileInput & { readonly geometry: Geometry };
  readonly reconciliation: Reconciled;
  readonly parameters: readonly ModelParameter[];
  /** The parameter rows with their comments, for the length-source choices. */
  readonly parameterComments: ReadonlyMap<string, string | null>;
}

/** The draft's parts with their records, layers and stored geometry, in code order. */
function planPartRows(db: CrafterWriter, revisionId: string): PlanPartRow[] {
  return db
    .select({
      id: planObject.id,
      code: planObject.code,
      layerId: planObject.layerId,
      layerCode: layer.code,
      part,
      stored: partGeometry,
    })
    .from(planObject)
    .innerJoin(part, eq(part.id, planObject.id))
    .innerJoin(layer, eq(layer.id, planObject.layerId))
    .leftJoin(partGeometry, eq(partGeometry.id, part.id))
    .where(and(eq(planObject.revisionId, revisionId), eq(planObject.objectType, 'part')))
    .orderBy(asc(planObject.code))
    .all();
}

export const materialRefOf = (row: typeof material.$inferSelect): MaterialRef => ({
  code: row.code,
  name: row.name,
  isWood: row.isWood,
});

/** The design's draft, its last import and its parts: what every read and command here needs. */
export function loadPlanState(library: Library, db: CrafterWriter, designCode: string): PlanState | Failure {
  const found = requireDesign(db, designCode);
  if (!found.ok) return found;
  const draft = requireDraft(db, found.design);
  if (!draft.ok) return draft;
  const input = loadReconcileInput(library, db, found.design, draft.revision);
  if ('ok' in input) return input;
  const reconciliation = reconcile(input.plan, input.findings);
  if (reconciliation.status === 'stopped' || input.geometry === null) {
    return failure(
      'import-stopped',
      `The last import of ${designCode} stopped on IDs carried by more than one object. Settle that on the reconcile screen first.`,
    );
  }
  const parameterRows = db
    .select()
    .from(parameter)
    .where(eq(parameter.revisionId, draft.revision.id))
    .orderBy(asc(parameter.name))
    .all();
  return {
    design: found.design,
    draft: draft.revision,
    input: { ...input, geometry: input.geometry },
    reconciliation,
    ...partsView(db, draft.revision.id, input.geometry),
    parameters: parameterRows.map((row) => ({ name: row.name, ...parameterValueOf(row) })),
    parameterComments: new Map(parameterRows.map((row) => [row.name, row.comment])),
  };
}

/** A part's own record as the rules read it. */
export function recordOf(row: PartRow, materials: ReadonlyMap<string, MaterialRef>): PartRecord {
  const { grainDirectionX: x, grainDirectionY: y, grainDirectionZ: z } = row;
  const { roughThicknessMm: t, roughWidthMm: w, roughLengthMm: l } = row;
  return {
    kind: row.kind,
    material: row.materialId === null ? null : (materials.get(row.materialId) ?? null),
    grainDirection: x === null || y === null || z === null ? null : [x, y, z],
    roughSize: t === null || w === null || l === null ? null : { thicknessMm: t, widthMm: w, lengthMm: l },
    lengthParameterName: row.lengthParameterName,
    typedLengthMm: row.typedLengthMm,
  };
}

const finishedSizeOf = (found: GeometryPart | undefined): FinishedSize | null => {
  const size = found?.measures?.finishedSize ?? null;
  return size === null ? null : { sizesMm: size.sizesMm, axes: size.axes };
};

/** What the last import measured of a part; null when the part is not in it. */
export function modelFactsOf(found: GeometryPart | undefined): ModelFacts | null {
  if (found === undefined) return null;
  return {
    finishedSize: finishedSizeOf(found),
    volumeMm3: found.measures?.volumeMm3 ?? null,
    shapeFingerprint: found.shapeFingerprint,
  };
}

/** The part's name for a person: its label in the model now, or when last seen, or its code. */
const nameOf = (state: PlanState, row: PlanPartRow): string =>
  state.found.get(row.code)?.label ?? row.stored?.label ?? row.code;

const leaderOf = (state: PartsView, row: PlanPartRow): PlanPartRow =>
  row.part.sameAsPartId === null ? row : (state.byId.get(row.part.sameAsPartId) ?? row);

/**
 * The layer a part is on (FR-37). A follower in an identical group is on its leader's: the group
 * is one specification, one cut-list row, so one trade's layer. The commands keep a follower's own
 * `plan_object.layer_id` equal to its leader's (`setPartLayer`, `confirmIdenticalGroup`, the split
 * and the succession); reading the leader's here keeps the rule true for a group confirmed before
 * they did.
 */
const layerOf = (state: PartsView, row: PlanPartRow): string => leaderOf(state, row).layerCode;

function cutListOf(state: PlanState, targetMoistureContentPct: number | null): CutList {
  const parts: CutListPart[] = state.parts.map((row) => ({
    code: row.code,
    name: nameOf(state, row),
    sameAsCode: row.part.sameAsPartId === null ? null : (state.byId.get(row.part.sameAsPartId)?.code ?? null),
    record: row.part.sameAsPartId === null ? recordOf(row.part, state.materials) : null,
    model: modelFactsOf(state.found.get(row.code)),
  }));
  return buildCutList({ parts, parameters: state.parameters, targetMoistureContentPct });
}

function groupMembersOf(state: PartsView): GroupMember[] {
  return state.parts.map((row) => ({
    code: row.code,
    sameAsCode: row.part.sameAsPartId === null ? null : (state.byId.get(row.part.sameAsPartId)?.code ?? null),
    isStandingAlone: row.part.isStandingAlone,
    shapeFingerprint: state.found.get(row.code)?.shapeFingerprint ?? null,
  }));
}

/** How each part stands against the last import, by code. */
function partModelStates(reconciliation: Reconciled): Map<string, PartModelState> {
  const states = new Map<string, PartModelState>();
  for (const p of reconciliation.unchanged) states.set(p.code, 'unchanged');
  for (const p of reconciliation.shapeChanged) states.set(p.code, 'shape-changed');
  for (const p of reconciliation.moved) states.set(p.code, 'moved');
  for (const p of reconciliation.missing) states.set(p.code, 'missing');
  return states;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** `GET /api/designs/:code/parts`: every part of the draft for the model view. */
export function readDesignParts(library: Library, designCode: string): DesignPartsResponse | Failure {
  const state = loadPlanState(library, library.db, designCode);
  if ('ok' in state) return state;
  const states = partModelStates(state.reconciliation);
  const cutList = cutListOf(state, state.design.targetMoistureContentPct);
  const missingOf = new Map<string, PartRecordResponse['part']['resolved']['missing']>();
  for (const row of cutList.groups.flatMap((g) => g.rows)) {
    for (const code of row.codes) missingOf.set(code, row.missing);
  }
  return {
    ok: true,
    designCode: state.design.code,
    modelState: state.input.modelState,
    importedSha256: state.input.importedSha256,
    parts: state.parts.map((row) => {
      const found = state.found.get(row.code);
      const leader = leaderOf(state, row);
      const record = recordOf(leader.part, state.materials);
      const missing = missingOf.get(row.code) ?? [];
      return {
        code: row.code,
        objectName: found?.objectName ?? row.stored?.objectName ?? null,
        label: found?.label ?? row.stored?.label ?? null,
        layerCode: layerOf(state, row),
        kind: record.kind,
        material: record.material,
        modelState: states.get(row.code) ?? 'missing',
        sameAsCode: leader === row ? null : leader.code,
        hasMesh: found?.measures != null,
        missing,
        isComplete: missing.length === 0,
      };
    }),
    unlinkedSolids: state.input.geometry.unlinkedSolids.map((s) => ({
      objectName: s.objectName,
      label: s.label,
    })),
    identicalProposals: proposeIdenticalGroups(groupMembersOf(state)).map((p) => ({
      shapeFingerprint: p.shapeFingerprint,
      codes: [...p.codes],
      joinsLeaderCode: p.joinsLeaderCode,
    })),
  };
}

/** `GET /api/designs/:code/parts/:partCode`: one part's full record for the panel. */
export function readPartRecord(
  library: Library,
  designCode: string,
  partCode: string,
): PartRecordResponse | Failure {
  const state = loadPlanState(library, library.db, designCode);
  if ('ok' in state) return state;
  return partRecordOf(state, partCode);
}

function partRecordOf(state: PlanState, partCode: string): PartRecordResponse | Failure {
  const row = state.byCode.get(partCode);
  if (row === undefined)
    return failure('part-not-found', `${state.design.code} has no part ${partCode} in its draft.`);
  const found = state.found.get(row.code);
  const leader = leaderOf(state, row);
  const record = recordOf(leader.part, state.materials);
  const resolved = resolvePart(record, modelFactsOf(state.found.get(leader.code)), state.parameters);
  const followers = followersByLeader(groupMembersOf(state));
  const ownFollowers = followers.get(row.code) ?? [];
  const role = leader !== row ? 'follower' : ownFollowers.length > 0 ? 'leader' : 'none';
  const memberCodes = role === 'none' ? [] : [leader.code, ...(followers.get(leader.code) ?? [])];
  const proposal =
    proposeIdenticalGroups(groupMembersOf(state)).find(
      (p) => p.codes.includes(row.code) || (role !== 'none' && p.joinsLeaderCode === leader.code),
    ) ?? null;
  const cutList = cutListOf(state, state.design.targetMoistureContentPct);
  const stored = row.stored;
  const storedSize =
    stored?.finishedSizeMinMm == null ||
    stored.finishedSizeMidMm === null ||
    stored.finishedSizeMaxMm === null ||
    stored.finishedSizeAxes === null
      ? null
      : {
          sizesMm: [stored.finishedSizeMinMm, stored.finishedSizeMidMm, stored.finishedSizeMaxMm] as [
            number,
            number,
            number,
          ],
          axes: stored.finishedSizeAxes,
        };
  return {
    ok: true,
    designCode: state.design.code,
    modelState: state.input.modelState,
    part: {
      code: row.code,
      layerCode: layerOf(state, row),
      modelState: partModelStates(state.reconciliation).get(row.code) ?? 'missing',
      fromModel:
        found === undefined
          ? null
          : {
              objectName: found.objectName,
              label: found.label,
              finishedSize: finishedSizeOf(found),
              volumeMm3: found.measures?.volumeMm3 ?? null,
              shapeFingerprint: found.shapeFingerprint,
              hints: { ...found.hints },
            },
      lastSeen:
        stored === null
          ? null
          : {
              objectName: stored.objectName,
              label: stored.label,
              finishedSize: storedSize,
              recordedAt: stored.recordedAt,
            },
      record: {
        isOwn: leader === row,
        kind: record.kind,
        material: record.material,
        grainDirection: record.grainDirection === null ? null : [...record.grainDirection],
        roughSize: record.roughSize,
        lengthParameterName: record.lengthParameterName,
        typedLengthMm: record.typedLengthMm,
      },
      resolved,
      group: {
        role,
        leaderCode: role === 'none' ? null : leader.code,
        memberCodes,
        isStandingAlone: row.part.isStandingAlone,
        proposal:
          proposal === null
            ? null
            : { codes: [...proposal.codes], joinsLeaderCode: proposal.joinsLeaderCode },
      },
      cutListRow: cutList.groups.flatMap((g) => g.rows).find((r) => r.codes.includes(row.code)) ?? null,
      notOnCutList: cutList.notOnList.find((n) => n.codes.includes(row.code)) ?? null,
    },
    lengthParameters: state.parameters
      .filter((p) => p.unit === 'mm')
      .map((p) => ({ name: p.name, valueMm: p.value, comment: state.parameterComments.get(p.name) ?? null })),
  };
}

/** `GET /api/designs/:code/cut-list`. */
export function readCutList(library: Library, designCode: string): CutListResponse | Failure {
  const state = loadPlanState(library, library.db, designCode);
  if ('ok' in state) return state;
  return {
    ok: true,
    designCode: state.design.code,
    modelState: state.input.modelState,
    importedSha256: state.input.importedSha256,
    importedAt: state.draft.importedAt,
    cutList: cutListOf(state, state.design.targetMoistureContentPct),
  };
}

/**
 * The design's `parts.glb` from the last import, or why there is none. The file goes with the
 * `geometry.json` that `loadReconcileInput` accepted: both are moved into `derived/` together.
 */
export function partsGlbPath(library: Library, designCode: string): { ok: true; path: string } | Failure {
  const state = loadPlanState(library, library.db, designCode);
  if ('ok' in state) return state;
  const file = path.join(designPaths(library.folderPath, state.design.folderPath).derived, glbFileName);
  if (!existsSync(file)) {
    return failure(
      'not-imported',
      `The meshes of the last import of ${designCode} are missing from derived/. Import the model again.`,
    );
  }
  return { ok: true, path: file };
}

// ---------------------------------------------------------------------------
// Commands on one part
// ---------------------------------------------------------------------------

export interface PartCommandInput {
  readonly designCode: string;
  readonly code: string;
}

type Busy = (design: DesignRow) => boolean;

/**
 * One command on one part's record, in one transaction: the plan state is read in it, the part
 * must be in the draft and lead or stand alone (a follower has no record, `part-is-follower`), and
 * `apply` validates and writes, or refuses. Answers the part's record as it is afterwards.
 */
function partCommand(
  library: Library,
  input: PartCommandInput,
  busy: Busy,
  apply: (tx: CrafterWriter, state: PlanState, row: PlanPartRow) => Failure | null,
): PartRecordResponse | Failure {
  const result = library.db.transaction((tx): { ok: true } | Failure => {
    const state = loadPlanState(library, tx, input.designCode);
    if ('ok' in state) return state;
    if (busy(state.design)) return designBusy(state.design.code);
    const row = state.byCode.get(input.code);
    if (row === undefined)
      return failure('part-not-found', `${state.design.code} has no part ${input.code} in its draft.`);
    if (row.part.sameAsPartId !== null) {
      const leaderCode = state.byId.get(row.part.sameAsPartId)?.code ?? 'its leader';
      return failure(
        'part-is-follower',
        `${input.code} is identical to ${leaderCode} and has no record of its own. Edit ${leaderCode}, or split ${input.code} out of the group first.`,
      );
    }
    return apply(tx, state, row) ?? { ok: true };
  });
  if (!result.ok) return result;
  return readPartRecord(library, input.designCode, input.code);
}

const setPart = (tx: CrafterWriter, id: string, values: Partial<typeof part.$inferInsert>) => {
  tx.update(part).set(values).where(eq(part.id, id)).run();
};

/** `setPartMaterial`: a material by code, or none. */
export function setPartMaterial(
  library: Library,
  input: PartCommandInput & { readonly materialCode: string | null },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, _state, row) => {
    if (input.materialCode === null) {
      setPart(tx, row.id, { materialId: null });
      return null;
    }
    const found = tx.select().from(material).where(eq(material.code, input.materialCode)).get();
    if (found === undefined)
      return failure('material-not-found', `There is no material ${input.materialCode}.`);
    setPart(tx, row.id, { materialId: found.id });
    return null;
  });
}

/** `setPartKind`: made, bought or natural (D13: only made is on the cut list). */
export function setPartKind(
  library: Library,
  input: PartCommandInput & { readonly kind: 'made' | 'bought' | 'natural' },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, _state, row) => {
    setPart(tx, row.id, { kind: input.kind });
    return null;
  });
}

/** Puts these plan objects on one layer. */
const setLayerOf = (tx: CrafterWriter, ids: readonly string[], layerId: string) => {
  if (ids.length > 0)
    tx.update(planObject)
      .set({ layerId })
      .where(inArray(planObject.id, [...ids]))
      .run();
};

/**
 * `setPartLayer` (FR-31, FR-37): one of the six fixed layers. On a leader the whole group moves:
 * a follower is on its leader's layer, and the command on a follower is refused like every part
 * command (`part-is-follower`).
 */
export function setPartLayer(
  library: Library,
  input: PartCommandInput & { readonly layerCode: string },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, state, row) => {
    const found = tx.select().from(layer).where(eq(layer.code, input.layerCode)).get();
    if (found === undefined)
      return failure(
        'layer-not-found',
        `There is no layer ${input.layerCode}. A part goes on one of the six layers: base, wood, electrical, stone, finish or safety.`,
      );
    // `partCommand` has refused a follower already; the plan names the group that moves with a leader.
    const plan = planLayerChange(groupMembersOf(state), row.code);
    if (!plan.ok) throw new Error(`${row.code}: ${plan.reason} after the follower check`);
    setLayerOf(
      tx,
      plan.codes.map((code) => state.byCode.get(code)?.id).filter((id) => id !== undefined),
      found.id,
    );
    return null;
  });
}

const mm = (value: number) => `${Math.round(value * 10) / 10} mm`;

/** `setGrainDirection`: one of the part's three measured directions (D17), or null to clear. */
export function setGrainDirection(
  library: Library,
  input: PartCommandInput & { readonly direction: readonly [number, number, number] | null },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, state, row) => {
    const record = recordOf(row.part, state.materials);
    const model = modelFactsOf(state.found.get(row.code));
    const checked = checkGrainDirection(record, model, input.direction);
    if (!checked.ok) {
      switch (checked.reason) {
        case 'grain-not-applicable':
          return failure(
            'grain-not-applicable',
            `${row.code} has no grain to choose: grain applies to a made part of wood whose box is its size. Set its kind and material first.`,
          );
        case 'no-geometry':
          return failure(
            'no-geometry',
            `${row.code} has no measured size in the last import, so its grain cannot be chosen.`,
          );
        case 'not-a-part-direction':
          return failure(
            'not-a-part-direction',
            `The direction is none of ${row.code}'s three measured directions. Choose one of the sizes the panel shows.`,
          );
      }
    }
    const [x, y, z] = checked.direction ?? [null, null, null];
    setPart(tx, row.id, { grainDirectionX: x, grainDirectionY: y, grainDirectionZ: z });
    return null;
  });
}

/** `setRoughSize`: never smaller than the finished size (D16), or null to clear. */
export function setRoughSize(
  library: Library,
  input: PartCommandInput & { readonly roughSize: RoughSize | null },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, state, row) => {
    const record = recordOf(row.part, state.materials);
    const model = modelFactsOf(state.found.get(row.code));
    const checked = checkRoughSize(record, model, state.parameters, input.roughSize);
    if (!checked.ok) {
      switch (checked.reason) {
        case 'rough-size-not-applicable':
          return failure(
            'rough-size-not-applicable',
            `${row.code} has no rough size: it applies to a made part of wood. Set its kind and material first.`,
          );
        case 'grain-not-determined':
          return failure(
            'grain-not-determined',
            `${row.code}'s grain is not known yet, so its length cannot be told from its width. Choose the grain first.`,
          );
        case 'no-geometry':
          return failure(
            'no-geometry',
            `${row.code} has no measured size in the last import to compare a rough size with.`,
          );
        case 'rough-smaller-than-finished':
          return failure(
            'rough-smaller-than-finished',
            `${row.code}: ${checked.conflicts.map((c) => `the rough ${c.direction}, ${mm(c.roughMm)}, is less than the finished ${c.direction}, ${mm(c.finishedMm)}`).join('; ')}.`,
            { roughSizeConflicts: [...checked.conflicts] },
          );
      }
    }
    const size = checked.roughSize;
    setPart(tx, row.id, {
      roughThicknessMm: size?.thicknessMm ?? null,
      roughWidthMm: size?.widthMm ?? null,
      roughLengthMm: size?.lengthMm ?? null,
    });
    return null;
  });
}

/** `setLengthSource` (D14): the box, a parameter of the model, or a typed length. */
export function setLengthSource(
  library: Library,
  input: PartCommandInput & {
    readonly source:
      | { readonly kind: 'box' }
      | { readonly kind: 'parameter'; readonly parameterName: string }
      | { readonly kind: 'typed'; readonly lengthMm: number };
  },
  busy: Busy,
): PartRecordResponse | Failure {
  return partCommand(library, input, busy, (tx, state, row) => {
    const model = modelFactsOf(state.found.get(row.code));
    const checked = checkLengthSource(model, state.parameters, input.source);
    if (!checked.ok) {
      const name = input.source.kind === 'parameter' ? input.source.parameterName : '';
      switch (checked.reason) {
        case 'no-geometry':
          return failure('no-geometry', `${row.code} has no measured size in the last import.`);
        case 'box-is-its-size':
          return failure(
            'box-is-its-size',
            `${row.code}'s length is measured from the model: its box is its size. A length from a parameter or typed in is only for a part whose box is not its size, such as a strip bent into a ring.`,
          );
        case 'parameter-not-found':
          return failure(
            'parameter-not-found',
            `The model of ${state.design.code} has no parameter ${name} in its last import.`,
            {
              parameterName: name,
            },
          );
        case 'parameter-not-a-length':
          return failure('parameter-not-a-length', `The parameter ${name} is not a length in millimetres.`, {
            parameterName: name,
          });
      }
    }
    setPart(tx, row.id, {
      lengthParameterName: checked.lengthParameterName,
      typedLengthMm: checked.typedLengthMm,
    });
    return null;
  });
}

// ---------------------------------------------------------------------------
// Identical groups (guidelines 6.4, D22)
// ---------------------------------------------------------------------------

/** The values that make a part a follower: no record of its own (the schema's follower rule). */
const followerValues = (leaderId: string): Partial<typeof part.$inferInsert> => ({
  sameAsPartId: leaderId,
  kind: null,
  materialId: null,
  roughThicknessMm: null,
  roughWidthMm: null,
  roughLengthMm: null,
  grainDirectionX: null,
  grainDirectionY: null,
  grainDirectionZ: null,
  lengthParameterName: null,
  typedLengthMm: null,
  isStandingAlone: false,
});

/**
 * The record of `from` (a leader) given to `to`, a congruent part: its kind, material and length
 * source, its grain direction carried by size index into `to`'s own axes (each part's directions
 * are in model axes, so a turned copy has other vectors), and the rough size when `withRoughSize`.
 */
function recordCopyFor(
  state: PartsView,
  from: PlanPartRow,
  to: PlanPartRow,
  withRoughSize: boolean,
): Partial<typeof part.$inferInsert> {
  const record = recordOf(from.part, state.materials);
  const direction = transferGrainDirection(
    record.grainDirection,
    finishedSizeOf(state.found.get(from.code)),
    finishedSizeOf(state.found.get(to.code)),
  );
  return {
    sameAsPartId: null,
    kind: from.part.kind,
    materialId: from.part.materialId,
    grainDirectionX: direction?.[0] ?? null,
    grainDirectionY: direction?.[1] ?? null,
    grainDirectionZ: direction?.[2] ?? null,
    lengthParameterName: from.part.lengthParameterName,
    typedLengthMm: from.part.typedLengthMm,
    roughThicknessMm: withRoughSize ? from.part.roughThicknessMm : null,
    roughWidthMm: withRoughSize ? from.part.roughWidthMm : null,
    roughLengthMm: withRoughSize ? from.part.roughLengthMm : null,
  };
}

/**
 * D22: the leader `leader` hands its group to the next member by code, which takes the whole
 * record (rough size included); the others follow the new leader. Returns the new leader's code,
 * or null when `leader` leads nobody. The caller decides what becomes of `leader` afterwards.
 */
export function handOverLeadership(tx: CrafterWriter, state: PartsView, leader: PlanPartRow): string | null {
  const succession = planSuccession(groupMembersOf(state), leader.code);
  if (succession === null) return null;
  const next = state.byCode.get(succession.newLeaderCode);
  if (next === undefined)
    throw new Error(`${succession.newLeaderCode} follows ${leader.code} but is not in the plan`);
  setPart(tx, next.id, recordCopyFor(state, leader, next, true));
  const others = succession.followerCodes
    .map((code) => state.byCode.get(code)?.id)
    .filter((id) => id !== undefined);
  if (others.length > 0) tx.update(part).set({ sameAsPartId: next.id }).where(inArray(part.id, others)).run();
  // The group stays on the layer it was on: the leaving leader's.
  setLayerOf(tx, [next.id, ...others], leader.layerId);
  return next.code;
}

/** `confirmIdenticalGroup`: see `planConfirmGroup` in `@crafter/domain`. */
export function confirmIdenticalGroup(
  library: Library,
  input: { readonly designCode: string; readonly codes: readonly string[] },
  busy: Busy,
): ConfirmIdenticalGroupResponse | Failure {
  return library.db.transaction((tx): ConfirmIdenticalGroupResponse | Failure => {
    const state = loadPlanState(library, tx, input.designCode);
    if ('ok' in state) return state;
    if (busy(state.design)) return designBusy(state.design.code);
    const plan = planConfirmGroup(groupMembersOf(state), input.codes);
    if (!plan.ok) {
      const list = plan.codes.join(', ');
      switch (plan.reason) {
        case 'part-not-found':
          return failure('part-not-found', `${state.design.code} has no part ${list} in its draft.`, {
            issues: [...plan.codes],
          });
        case 'not-identical':
          return failure(
            'not-identical',
            `${list} ${plan.codes.length === 1 ? 'does' : 'do'} not have the same shape as the others in the last import, so they cannot be one group.`,
            { issues: [...plan.codes] },
          );
        case 'already-grouped':
          return failure(
            'already-grouped',
            `${list} already ${plan.codes.length === 1 ? 'belongs' : 'belong'} to another group. Split ${plan.codes.length === 1 ? 'it' : 'them'} out first.`,
            { issues: [...plan.codes] },
          );
      }
    }
    const leader = state.byCode.get(plan.leaderCode);
    if (leader === undefined)
      throw new Error(`${plan.leaderCode} was planned to lead but is not in the plan`);
    const ids = plan.newFollowerCodes
      .map((code) => state.byCode.get(code)?.id)
      .filter((id) => id !== undefined);
    if (ids.length > 0) tx.update(part).set(followerValues(leader.id)).where(inArray(part.id, ids)).run();
    // A follower is on its leader's layer.
    setLayerOf(tx, ids, leader.layerId);
    // Grouping by the owner's choice ends a part's standing alone.
    if (leader.part.isStandingAlone) setPart(tx, leader.id, { isStandingAlone: false });
    const followerCodes = tx
      .select({ code: planObject.code })
      .from(part)
      .innerJoin(planObject, eq(planObject.id, part.id))
      .where(eq(part.sameAsPartId, leader.id))
      .all()
      .map((row) => row.code)
      .sort(compareCodes);
    return { ok: true, designCode: state.design.code, leaderCode: leader.code, followerCodes };
  });
}

/** `splitFromIdenticalGroup` (D22): see `planSplit` in `@crafter/domain`. */
export function splitFromIdenticalGroup(
  library: Library,
  input: PartCommandInput,
  busy: Busy,
): SplitFromIdenticalGroupResponse | Failure {
  return library.db.transaction((tx): SplitFromIdenticalGroupResponse | Failure => {
    const state = loadPlanState(library, tx, input.designCode);
    if ('ok' in state) return state;
    if (busy(state.design)) return designBusy(state.design.code);
    const plan = planSplit(groupMembersOf(state), input.code);
    if (!plan.ok) {
      return plan.reason === 'part-not-found'
        ? failure('part-not-found', `${state.design.code} has no part ${input.code} in its draft.`)
        : failure('not-grouped', `${input.code} is in no identical group.`);
    }
    const row = state.byCode.get(plan.code);
    const from = state.byCode.get(plan.recordFromCode);
    if (row === undefined || from === undefined)
      throw new Error(`${input.code}: the split names a part not in the plan`);
    if (plan.newLeaderCode === null) {
      // A follower leaves: a copy of the leader's record, without the rough size (the design's G2 board).
      setPart(tx, row.id, { ...recordCopyFor(state, from, row, false), isStandingAlone: true });
      // It keeps the layer it was on as a follower, its leader's.
      setLayerOf(tx, [row.id], from.layerId);
    } else {
      handOverLeadership(tx, state, row);
      setPart(tx, row.id, { isStandingAlone: true });
    }
    return {
      ok: true,
      designCode: state.design.code,
      code: plan.code,
      leaderCode: plan.leaderCode,
      followerCodes: [...plan.followerCodes],
    };
  });
}
