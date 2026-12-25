/**
 * Reconciliation on the server (roadmap V1.3, guidelines 7.4, FR-61, FR-58): the read
 * `GET /api/designs/:code/reconciliation`, computed on every call from the last import and the
 * plan (derived, never stored), and the one reconcile command that needs no write to the model,
 * `adoptParts`.
 *
 * The rules are `reconcile` in `@crafter/domain`. This module only gathers its input: the plan's
 * parts with their stored geometry (`part_geometry`), and what the last import found, mapped from
 * `geometry.json` field by field so that fields the bridge adds later change nothing here.
 *
 * The commands that need the bridge's `stamp` job (confirming unlinked solids, reassigning a
 * missing part, resolving a duplicate, deleting a part's record) are in `reconcile-commands.ts`;
 * they take their preconditions from `settledInput` and `loadReconcileInput` here.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { geometryFileName, geometrySchema, type Geometry } from '@crafter/bridge';
import {
  compareCodes,
  reconcile,
  type FoundPart,
  type ImportFindings,
  type PartGeometry,
  type PlanPart,
} from '@crafter/domain';
import {
  and,
  eq,
  layer,
  material,
  part,
  partGeometry,
  partKinds,
  planObject,
  parseCode,
  peekCodes,
  recordExistingCode,
  ulid,
  type CrafterWriter,
  type Library,
  type PartKind,
} from '@crafter/schema';
import type {
  AdoptPartsResponse,
  ConventionFinding,
  FinishedSize,
  ModelCheck,
  ModelState,
  Reconciliation,
  ReconciliationResponse,
  UnsupportedObject,
} from '@crafter/schema/api';
import { designPaths, modelFileName, sha256OfFile } from './design-files.ts';
import {
  failure,
  modelStateOf,
  requireDesign,
  requireDraft,
  type DesignRow,
  type Failure,
  type RevisionRow,
} from './designs.ts';
import { designBusy, importStopFileName, importStopSchema } from './model-import.ts';
import { partGeometryValues, storePartGeometry } from './part-geometry.ts';

type GeometryPart = Geometry['parts'][number];
type GeometrySolid = Geometry['unlinkedSolids'][number];
type Measures = NonNullable<GeometryPart['measures']>;

const finishedSizeOf = (measures: Measures | null): FinishedSize | null =>
  measures?.finishedSize == null
    ? null
    : { sizesMm: measures.finishedSize.sizesMm, axes: measures.finishedSize.axes };

/** One part of `geometry.json` as the rules see it. Only these fields are read. */
export function foundPartOf(found: GeometryPart): FoundPart {
  return {
    crafterId: found.crafterId,
    objectName: found.objectName,
    label: found.label,
    shapeFingerprint: found.shapeFingerprint,
    placementFingerprint: found.placementFingerprint,
    volumeMm3: found.measures?.volumeMm3 ?? null,
    centreMm: found.measures?.centreMm ?? null,
    finishedSize: finishedSizeOf(found.measures),
    problems: [...found.problems],
    hints: { ...found.hints },
  };
}

const foundSolidOf = (solid: GeometrySolid) => ({
  objectName: solid.objectName,
  label: solid.label,
  typeId: solid.typeId,
  shapeFingerprint: solid.shapeFingerprint,
  finishedSize: finishedSizeOf(solid.measures),
});

/**
 * The import's "check my model" list, passed through as plain data. Assigning the bridge's values
 * to the API's types is the compile-time half of keeping the two closed sets of codes equal: a
 * code the bridge adds does not compile here (`model-check.test.ts` is the run-time half).
 */
export function modelCheckOf(geometry: Geometry): ModelCheck {
  const unsupportedObjects: UnsupportedObject[] = geometry.unsupportedObjects.map((o) => ({
    ...o,
    sourceObjectNames: [...o.sourceObjectNames],
  }));
  const conventionFindings: ConventionFinding[] = geometry.conventionFindings.map((f) => ({ ...f }));
  return { unsupportedObjects, conventionFindings };
}

/** What the rules need from `geometry.json`. */
export const findingsOf = (geometry: Geometry): ImportFindings => ({
  parts: geometry.parts.map(foundPartOf),
  unlinkedSolids: geometry.unlinkedSolids.map(foundSolidOf),
  duplicateIds: [],
});

type GeometryRow = typeof partGeometry.$inferSelect;

function storedOf(row: GeometryRow): PartGeometry {
  const { centreXMm: x, centreYMm: y, centreZMm: z } = row;
  const {
    finishedSizeMinMm: min,
    finishedSizeMidMm: mid,
    finishedSizeMaxMm: max,
    finishedSizeAxes: axes,
  } = row;
  return {
    objectName: row.objectName,
    label: row.label,
    shapeFingerprint: row.shapeFingerprint,
    placementFingerprint: row.placementFingerprint,
    volumeMm3: row.volumeMm3,
    centreMm: x === null || y === null || z === null ? null : [x, y, z],
    finishedSize:
      min === null || mid === null || max === null || axes === null
        ? null
        : { sizesMm: [min, mid, max], axes },
  };
}

/** The draft's parts with what they looked like when last reconciled. */
export function planPartsOf(db: CrafterWriter, revisionId: string): PlanPart[] {
  const rows = db
    .select({
      id: planObject.id,
      code: planObject.code,
      sameAsPartId: part.sameAsPartId,
      geometry: partGeometry,
    })
    .from(planObject)
    .innerJoin(part, eq(part.id, planObject.id))
    .leftJoin(partGeometry, eq(partGeometry.id, part.id))
    .where(and(eq(planObject.revisionId, revisionId), eq(planObject.objectType, 'part')))
    .all();
  const codeById = new Map(rows.map((row) => [row.id, row.code]));
  return rows.map((row) => ({
    code: row.code,
    sameAsCode: row.sameAsPartId === null ? null : (codeById.get(row.sameAsPartId) ?? null),
    stored: row.geometry === null ? null : storedOf(row.geometry),
  }));
}

export interface ReconcileInput {
  readonly modelState: ModelState;
  /** The model the findings come from. */
  readonly importedSha256: string;
  readonly plan: readonly PlanPart[];
  readonly findings: ImportFindings;
  /** The parsed `geometry.json`; null when the last import stopped on duplicated IDs. */
  readonly geometry: Geometry | null;
}

/**
 * Everything a reconciliation needs for the draft revision, or why there is nothing to reconcile:
 * no model, or no import of the revision's model whose output is still in `derived/`.
 */
export function loadReconcileInput(
  library: Library,
  db: CrafterWriter,
  designRow: DesignRow,
  draft: RevisionRow,
): ReconcileInput | Failure {
  const paths = designPaths(library.folderPath, designRow.folderPath);
  const fileSha256 = sha256OfFile(paths.model);
  if (fileSha256 === null)
    return failure('no-model', `${designRow.code} has no model. Attach its .FCStd file first.`);
  const modelState = modelStateOf(fileSha256, draft);
  const plan = planPartsOf(db, draft.id);

  const stopFile = path.join(paths.derived, importStopFileName);
  if (existsSync(stopFile)) {
    const stop = importStopSchema.safeParse(JSON.parse(readFileSync(stopFile, 'utf8')));
    if (stop.success && stop.data.modelSha256 === fileSha256) {
      return {
        modelState,
        importedSha256: fileSha256,
        plan,
        findings: { parts: [], unlinkedSolids: [], duplicateIds: stop.data.duplicates },
        geometry: null,
      };
    }
  }

  const notImported = (why: string) =>
    failure('not-imported', `${why} Import the model of ${designRow.code} to see what it holds.`);
  if (draft.modelSha256 === null || draft.freecadVersion === null) {
    return notImported(`The model of ${designRow.code} has not been imported since it was attached.`);
  }
  const geometryFile = path.join(paths.derived, geometryFileName);
  if (!existsSync(geometryFile))
    return notImported('The output of the last import is missing from derived/.');
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(geometryFile, 'utf8'));
  } catch {
    return notImported('The output of the last import in derived/ cannot be read.');
  }
  // A geometry.json from an older bridge fails here: derived/ is rebuilt by importing again.
  const parsed = geometrySchema.safeParse(json);
  if (!parsed.success)
    return notImported('The output of the last import in derived/ is from another version of Crafter.');
  if (parsed.data.model.sha256 !== draft.modelSha256) {
    return notImported('The output in derived/ is of another model than the one the revision holds.');
  }
  return {
    modelState,
    importedSha256: draft.modelSha256,
    plan,
    findings: findingsOf(parsed.data),
    geometry: parsed.data,
  };
}

/** The highest part-code number the model carries, so new codes come after every code in the file. */
export function highestPartCodeIn(geometry: Geometry): { number: number; code: string } | null {
  let highest: { number: number; code: string } | null = null;
  for (const found of geometry.parts) {
    const parsed = parseCode(found.crafterId);
    if (!parsed.ok || parsed.prefix !== 'P') continue;
    if (highest === null || parsed.number > highest.number)
      highest = { number: parsed.number, code: found.crafterId };
  }
  return highest;
}

/** The model file's name as the import read it; the design's own name for it when there is no import. */
const modelFileNameOf = (geometry: Geometry | null): string => geometry?.model.fileName ?? modelFileName;

/** `GET /api/designs/:code/reconciliation`. */
export function readReconciliation(library: Library, code: string): ReconciliationResponse | Failure {
  const found = requireDesign(library.db, code);
  if (!found.ok) return found;
  const draft = requireDraft(library.db, found.design);
  if (!draft.ok) return draft;
  const input = loadReconcileInput(library, library.db, found.design, draft.revision);
  if ('ok' in input) return input;
  const reconciliation = reconcile(input.plan, input.findings);
  const unlinkedCount = reconciliation.status === 'reconciled' ? reconciliation.unlinked.length : 0;
  const floor = input.geometry === null ? null : highestPartCodeIn(input.geometry);
  return {
    ok: true,
    designCode: found.design.code,
    modelState: input.modelState,
    importedSha256: input.importedSha256,
    lastImport: {
      importedAt: draft.revision.importedAt,
      freecadVersion: draft.revision.freecadVersion,
      modelFileName: modelFileNameOf(input.geometry),
      helperCount: input.geometry?.helperCount ?? null,
      parameterCount: input.geometry?.parameters.length ?? null,
      staleObjectNames: input.geometry === null ? [] : [...input.geometry.staleObjectNames],
    },
    nextPartCodes:
      unlinkedCount === 0
        ? []
        : peekCodes(library.db, found.design.id, 'part', unlinkedCount, floor?.number ?? 0),
    reconciliation,
    modelCheck: input.geometry === null ? null : modelCheckOf(input.geometry),
  };
}

export type SettledInput =
  | {
      ok: true;
      input: ReconcileInput & { geometry: Geometry };
      reconciliation: Extract<Reconciliation, { status: 'reconciled' }>;
    }
  | Failure;

/** The settled findings a command acts on: the model must be the one imported, and not stopped. */
export function settledInput(
  library: Library,
  db: CrafterWriter,
  designRow: DesignRow,
  draft: RevisionRow,
): SettledInput {
  const input = loadReconcileInput(library, db, designRow, draft);
  if ('ok' in input) return input;
  const reconciliation = reconcile(input.plan, input.findings);
  if (reconciliation.status === 'stopped') {
    return failure(
      'import-stopped',
      `The last import of ${designRow.code} stopped: ${reconciliation.duplicateIds.map((d) => d.crafterId).join(', ')} ${reconciliation.duplicateIds.length === 1 ? 'is' : 'are'} on more than one object. Settle that first.`,
    );
  }
  if (input.modelState !== 'imported' || input.geometry === null) {
    return failure(
      'model-changed-since-import',
      `The model of ${designRow.code} changed since it was imported. Import it again, then settle what it holds.`,
    );
  }
  return { ok: true, input: { ...input, geometry: input.geometry }, reconciliation };
}

/** Inserts a part's `plan_object` and `part` rows. For the reconcile commands. */
export function insertPart(
  db: CrafterWriter,
  values: { revisionId: string; code: string; layerId: string; kind: PartKind; materialId: string | null },
): string {
  const id = ulid();
  db.insert(planObject)
    .values({
      id,
      revisionId: values.revisionId,
      code: values.code,
      objectType: 'part',
      layerId: values.layerId,
    })
    .run();
  db.insert(part).values({ id, kind: values.kind, materialId: values.materialId }).run();
  return id;
}

/** Where an adopted part goes when its layer hint names no layer (FR-37: every object has one). */
export const defaultLayerCode = 'wood';
/** The kind of an adopted part whose hint maps to no kind. */
export const defaultPartKind: PartKind = 'made';

/**
 * Kind hints that are not a kind but map onto one (D15): the model's "part" is a made part, and its
 * "placeholder" is a bought part, to be chosen (placeholders arrive as their own records in Phase
 * 3). A hint that maps is not reported as unmapped.
 */
export const kindHintAliases: ReadonlyMap<string, PartKind> = new Map([
  ['part', 'made'],
  ['placeholder', 'bought'],
]);

const normalised = (text: string) => text.trim().toLowerCase();

export type LayerRow = typeof layer.$inferSelect;
type MaterialRow = typeof material.$inferSelect;
type Unmapped = AdoptPartsResponse['unmapped'][number];

/** The layers and materials hints are mapped against, read once per command. */
export function hintTargets(db: CrafterWriter): {
  layers: LayerRow[];
  materials: MaterialRow[];
  fallbackLayer: LayerRow;
} {
  const layers = db.select().from(layer).all();
  const materials = db.select().from(material).all();
  const fallbackLayer = layers.find((row) => row.code === defaultLayerCode);
  if (fallbackLayer === undefined) throw new Error(`The fixed layer ${defaultLayerCode} is missing`);
  return { layers, materials, fallbackLayer };
}

/**
 * A new part's layer, kind and material from its import hints (guidelines section 4: read once,
 * when the part first enters the plan), and every hint that did not map. The same for a part
 * adopted and a part confirmed, so a confirmation that has to be finished by adopting (after a
 * failure, see `reconcile-commands.ts`) gives the same record.
 */
export function partValuesFromHints(
  code: string,
  hints: GeometryPart['hints'],
  targets: ReturnType<typeof hintTargets>,
): { layer: LayerRow; kind: PartKind; material: MaterialRow | null; unmapped: Unmapped[] } {
  const unmapped: Unmapped[] = [];
  const layerRow = targets.layers.find((row) => hints.layer !== null && row.code === normalised(hints.layer));
  if (layerRow === undefined)
    unmapped.push({ code, field: 'layer', hint: hints.layer, applied: defaultLayerCode });
  const kindHint = hints.kind === null ? null : normalised(hints.kind);
  const kind =
    kindHint === null
      ? undefined
      : (partKinds.find((candidate) => candidate === kindHint) ?? kindHintAliases.get(kindHint));
  if (kind === undefined) unmapped.push({ code, field: 'kind', hint: hints.kind, applied: defaultPartKind });
  const materialRow = targets.materials.find(
    (row) => hints.material !== null && normalised(row.name) === normalised(hints.material),
  );
  if (materialRow === undefined && hints.material !== null) {
    unmapped.push({ code, field: 'material', hint: hints.material, applied: null });
  }
  return {
    layer: layerRow ?? targets.fallbackLayer,
    kind: kind ?? defaultPartKind,
    material: materialRow ?? null,
    unmapped,
  };
}

/**
 * Inserts a part that enters the plan from the model, with the code it carries there, its hints
 * mapped and its geometry stored. For `adoptParts` and `confirmUnlinkedSolids`. `chosenLayer`, the
 * owner's choice on the reconcile screen, replaces the layer hint: then the hint is not read and
 * not reported as unmapped.
 */
export function insertFoundPart(
  db: CrafterWriter,
  revisionId: string,
  found: GeometryPart,
  targets: ReturnType<typeof hintTargets>,
  now: Date,
  chosenLayer: LayerRow | null = null,
): { adopted: AdoptPartsResponse['adopted'][number]; unmapped: Unmapped[] } {
  const hinted = partValuesFromHints(found.crafterId, found.hints, targets);
  const values =
    chosenLayer === null
      ? hinted
      : {
          ...hinted,
          layer: chosenLayer,
          unmapped: hinted.unmapped.filter((entry) => entry.field !== 'layer'),
        };
  const partId = insertPart(db, {
    revisionId,
    code: found.crafterId,
    layerId: values.layer.id,
    kind: values.kind,
    materialId: values.material?.id ?? null,
  });
  storePartGeometry(db, partGeometryValues(partId, found, now));
  return {
    adopted: {
      code: found.crafterId,
      layerCode: values.layer.code,
      kind: values.kind,
      materialCode: values.material?.code ?? null,
    },
    unmapped: values.unmapped,
  };
}

export interface AdoptPartsInput {
  readonly designCode: string;
  readonly codes: readonly string[];
}

/**
 * `adoptParts`: parts found in the model with IDs the plan does not know become parts of the
 * draft, with the codes they carry, their import hints mapped where they map, and their geometry
 * stored. The code counter is raised past each, so no code is handed out twice. One transaction.
 * Refused while a command holds the design (`busy`).
 */
export function adoptParts(
  library: Library,
  input: AdoptPartsInput,
  now: Date,
  busy: (design: DesignRow) => boolean = () => false,
): AdoptPartsResponse | Failure {
  return library.db.transaction((tx): AdoptPartsResponse | Failure => {
    const found = requireDesign(tx, input.designCode);
    if (!found.ok) return found;
    const draft = requireDraft(tx, found.design);
    if (!draft.ok) return draft;
    if (busy(found.design)) return designBusy(found.design.code);
    const settled = settledInput(library, tx, found.design, draft.revision);
    if (!settled.ok) return settled;

    const adoptable = new Set(
      settled.reconciliation.toAdopt.filter((p) => p.hasValidCode).map((p) => p.code),
    );
    const requested = [...new Set(input.codes)];
    const refused = requested.filter((code) => !adoptable.has(code));
    if (refused.length > 0) {
      return failure(
        'not-adoptable',
        `${refused.join(', ')} ${refused.length === 1 ? 'is' : 'are'} not among the parts to adopt: either not in the model or already in the plan.`,
        { issues: refused },
      );
    }

    const targets = hintTargets(tx);
    const partsById = new Map(settled.input.geometry.parts.map((p) => [p.crafterId, p]));
    const adopted: AdoptPartsResponse['adopted'] = [];
    const unmapped: AdoptPartsResponse['unmapped'] = [];
    for (const code of [...requested].sort(compareCodes)) {
      const geometryPart = partsById.get(code);
      if (geometryPart === undefined) throw new Error(`${code} was to adopt but is not in geometry.json`);
      const inserted = insertFoundPart(tx, draft.revision.id, geometryPart, targets, now);
      const recorded = recordExistingCode(tx, found.design.id, code);
      // The code came through planObjectCodeSchema and the rules; a bad one here is a bug.
      if (!recorded.ok) throw new Error(`${code} is not a part code`);
      adopted.push(inserted.adopted);
      unmapped.push(...inserted.unmapped);
    }
    return { ok: true, designCode: found.design.code, adopted, unmapped };
  });
}
