// The HTTP API's response shapes: the server builds them, the client parses them with the same
// schemas, so the contract has one home. Zod only; this file loads no database and no Node API,
// so the browser may import it (`@crafter/schema/api`).
//
// URL convention (apps/server/README.md):
// - A read is `GET /api/...`, named for what it returns (`/api/designs/HX-001`). It changes nothing.
// - A command is `POST /api/commands/<commandName>`, a named action on the plan (guidelines 8,
//   rule 2). Its body is JSON, parsed with the command's request schema below; `attachModel`, which
//   carries a file, is `multipart/form-data`. A command answers `{ ok: true, ... }` or a failure.
// - Designs are named by their code everywhere in the API, never by their database id.
import { z } from 'zod';
import {
  designCodeSchema,
  partKindSchema,
  planObjectCodeSchema,
  revisionStatusSchema,
} from './closed-sets.ts';

/** Why a request failed. A closed set; the HTTP status says the class, this says the cause. */
export const apiFailureReasons = [
  /** A route input did not parse (400). `issues` says which. */
  'invalid-request',
  /** No route at this path, or development routes are off (404). */
  'not-found',
  /** The request body is larger than the server accepts (413). */
  'payload-too-large',
  /** No design has the code in the request (404). */
  'design-not-found',
  /** `createDesign`: another design already has this code (409). */
  'design-code-taken',
  /** `createDesign`: the design's folder exists on disk although no design owns it (409). */
  'design-folder-exists',
  /** A design may have one draft revision only (409, guidelines 8.1). */
  'draft-exists',
  /** The design has no draft revision: its latest revision is released or superseded (409). */
  'revision-not-draft',
  /** `attachModel`: the upload is not a zip holding `Document.xml`, so not a `.FCStd` (422). */
  'not-a-freecad-model',
  /** An import of this design is running; the command must wait for it (409). */
  'import-running',
  /** The design has no model file to import (409). */
  'no-model',
  /**
   * The bridge's `import` job failed. `bridgeReason` is the bridge's own reason: 422 when the
   * model is at fault (unreadable, one ID on several objects, changed while read), 502 otherwise.
   */
  'import-failed',
  /**
   * `importModel`: a `Params` cell holds a value Crafter has no column for, a unit other than
   * millimetres, degrees or none, or text (422). `parameterName` names it; nothing is imported.
   */
  'unsupported-parameter',
  /** The model has not been imported, or its last import's output is missing or out of date (409). */
  'not-imported',
  /** The model file changed since the last import; a command would act on stale findings (409). */
  'model-changed-since-import',
  /** The last import stopped on duplicated IDs; nothing else can be settled until they are (409). */
  'import-stopped',
  /** `adoptParts`: a code is not among the parts to adopt (409). `issues` lists them. */
  'not-adoptable',
  /**
   * A command that writes the design's model (stamp, then import) is running; this request must
   * wait for it to finish (409). Nothing was done.
   */
  'design-busy',
  /**
   * The server does not write model files in this library (403): until the owner has checked a
   * stamped file in FreeCAD's interface (roadmap V1.4), only a temporary library is stamped.
   */
  'stamping-disabled',
  /**
   * The bridge's `stamp` job refused or failed. `stampReason` is its own reason: 422 when the model
   * is at fault (changed since the import, stale, would not validate), 502 otherwise. `issues`
   * names the objects or refused operations where the bridge does.
   */
  'stamp-failed',
  /** An object named in the request is not an unlinked solid of the last import (409). `issues` lists them. */
  'not-unlinked',
  /** No part with this code in the draft (404). */
  'part-not-found',
  /** `reassignPart`: the part is not missing from the model (409). */
  'not-missing',
  /** `deletePart`: another record points at the part, so it cannot go (409). `issues` names them where known. */
  'part-referenced',
  /** `resolveDuplicateId`: the last import of the file as it is did not stop on duplicated IDs (409). */
  'import-not-stopped',
  /** `resolveDuplicateId`: the code is not duplicated in the stopped import, or the object does not carry it (409). */
  'not-duplicated',
  /** A bug in the server (500). */
  'internal',
] as const;
export type ApiFailureReason = (typeof apiFailureReasons)[number];

/**
 * Every way the bridge's `import` can fail (`ImportFailure` in `@crafter/bridge`, whose README
 * says when each happens). A copy, because this package imports no other workspace; the server
 * assigns the bridge's reason to this type, so a reason added there fails to compile until it is
 * added here.
 */
export const bridgeImportFailureReasons = [
  'freecad-not-found',
  'timeout',
  'no-result-file',
  'invalid-result',
  'version-mismatch',
  'script-error',
  'unexpected-exit',
  'model-not-found',
  'model-unreadable',
  'duplicate-ids',
  'model-changed',
  'invalid-input',
] as const;
export type BridgeImportFailureReason = (typeof bridgeImportFailureReasons)[number];

/**
 * Every way the bridge's `stamp` can fail (`StampFailure` in `@crafter/bridge`, whose README says
 * when each happens). A copy for the same reason as `bridgeImportFailureReasons`: the server
 * assigns the bridge's reason to this type, so a reason added there fails to compile until it is
 * added here.
 */
export const bridgeStampFailureReasons = [
  'freecad-not-found',
  'timeout',
  'no-result-file',
  'invalid-result',
  'version-mismatch',
  'script-error',
  'unexpected-exit',
  'invalid-input',
  'model-not-found',
  'model-unreadable',
  'model-changed',
  'model-stale',
  'operations-refused',
  'recompute-failed',
  'geometry-changed',
  'invalid-parts',
  'duplicate-ids',
  'interface-data-conflict',
  'verification-failed',
  'swap-failed',
] as const;
export type BridgeStampFailureReason = (typeof bridgeStampFailureReasons)[number];

/** One `CrafterId` carried by several objects (guidelines 7.4): the import stops. */
export const duplicateIdSchema = z.object({ crafterId: z.string(), objectNames: z.array(z.string()) });
export type DuplicateId = z.infer<typeof duplicateIdSchema>;

export const apiFailureSchema = z.object({
  ok: z.literal(false),
  reason: z.enum(apiFailureReasons),
  /** For a person: what happened and what to do next. */
  message: z.string(),
  issues: z.array(z.string()).optional(),
  /** With `import-failed`: the bridge's own reason. */
  bridgeReason: z.enum(bridgeImportFailureReasons).optional(),
  /** With `stamp-failed`: the bridge's own reason. */
  stampReason: z.enum(bridgeStampFailureReasons).optional(),
  /** With `bridgeReason: 'duplicate-ids'`: every duplicated ID with every object that carries it. */
  duplicates: z.array(duplicateIdSchema).optional(),
  /** With `unsupported-parameter`: the alias of the cell. */
  parameterName: z.string().optional(),
});
export type ApiFailure = z.infer<typeof apiFailureSchema>;

/** `GET /api/health`. */
export const healthSchema = z.object({
  ok: z.literal(true),
  /** Read from the library's database: the fixed layers, 6 in every library. */
  layerCount: z.number().int(),
  /** The FreeCAD `major.minor` the bridge is configured to accept. */
  freecadMajorMinor: z.string(),
  /** Whether the development routes are registered. */
  devRoutes: z.boolean(),
});
export type Health = z.infer<typeof healthSchema>;

// Development routes (roadmap P0.8): the stack smoke test. Not the product's API.

/** The fixtures a development route can import. */
export const devFixtureNames = ['hex-pendant'] as const;
export type DevFixtureName = (typeof devFixtureNames)[number];
export const devFixtureNameSchema = z.enum(devFixtureNames);

/** One part as the viewer smoke test shows it. Sizes come from the model, never typed in. */
export const devPartSchema = z.object({
  /** The part's `CrafterId`. */
  id: planObjectCodeSchema,
  /** The FreeCAD label, for a person; never used to identify the part. */
  label: z.string(),
  /** The finished size (the blank), sorted ascending; null when the part has no solid. */
  finishedSizeMm: z.tuple([z.number(), z.number(), z.number()]).nullable(),
  /** The model's `CrafterLayer` import hint, or null. Not authoritative (guidelines section 4). */
  layerHint: z.string().nullable(),
});
export type DevPart = z.infer<typeof devPartSchema>;

/** `GET /api/dev/fixtures/:fixture/parts`. */
export const devPartListSchema = z.object({
  ok: z.literal(true),
  fixture: devFixtureNameSchema,
  parts: z.array(devPartSchema),
});
export type DevPartList = z.infer<typeof devPartListSchema>;

/** The media type of `parts.glb` (glTF 2.0 binary). */
export const glbMediaType = 'model/gltf-binary';

// ---------------------------------------------------------------------------
// Designs (roadmap V1.1, FR-02)
// ---------------------------------------------------------------------------

/** A text a person typed: trimmed, and empty is the same as none. */
const optionalText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === '' ? null : value));

/** `POST /api/commands/createDesign`: a design and its first draft revision, in one transaction. */
export const createDesignRequestSchema = z.object({
  /** `HX-001`: see `designCodePattern`. Permanent; it also names the design's folder. */
  code: designCodeSchema,
  name: z.string().trim().min(1).max(200),
  intendedUse: optionalText(2000),
});
export type CreateDesignRequest = z.input<typeof createDesignRequestSchema>;

/** One revision as the screens show it. */
export const revisionSummarySchema = z.object({
  number: z.number().int().min(1),
  status: revisionStatusSchema,
  /** SHA-256 of the model this revision holds: set by `attachModel`, confirmed by `importModel`. */
  modelSha256: z.string().nullable(),
  /** FreeCAD version of the last import of that model, `26.3.0`; null until it is imported. */
  freecadVersion: z.string().nullable(),
  createdAt: z.string(),
});
export type RevisionSummary = z.infer<typeof revisionSummarySchema>;

/**
 * Where the design's model file stands against its revision, worked out on every read from the
 * file's hash now (never stored):
 * - `none`: no model file is attached;
 * - `not-imported`: the file is the one attached, and it has not been imported since;
 * - `changed-since-import`: the file's bytes differ from the revision's model, for example after
 *   it was saved in FreeCAD. Import it again;
 * - `imported`: the file is the one last imported.
 */
export const modelStates = ['none', 'not-imported', 'changed-since-import', 'imported'] as const;
export type ModelState = (typeof modelStates)[number];
export const modelStateSchema = z.enum(modelStates);

export const designSummarySchema = z.object({
  code: designCodeSchema,
  name: z.string(),
  intendedUse: z.string().nullable(),
  /** Relative to the library: `designs/HX-001-hex-pendant`. Never renamed. */
  folderPath: z.string(),
  createdAt: z.string(),
  /** The draft revision's number, or null when the design has none. */
  draftNumber: z.number().int().nullable(),
  hasModel: z.boolean(),
});
export type DesignSummary = z.infer<typeof designSummarySchema>;

/** `GET /api/designs`: every design, by code. */
export const designListSchema = z.object({
  ok: z.literal(true),
  designs: z.array(designSummarySchema),
});
export type DesignList = z.infer<typeof designListSchema>;

/** `GET /api/designs/:code`, and the answer to `createDesign`. */
/** A value of the `Params` sheet with its unit, as `parameter` stores it: millimetres, degrees or none. */
export const parameterValueSchema = z.object({
  value: z.number(),
  unit: z.enum(['mm', 'deg']).nullable(),
});
export type ParameterValue = z.infer<typeof parameterValueSchema>;

export const parameterSchema = parameterValueSchema.extend({
  name: z.string(),
  comment: z.string().nullable(),
});

export const designDetailSchema = z.object({
  ok: z.literal(true),
  design: designSummarySchema.extend({ roomConditions: z.string().nullable() }),
  /** The draft revision, or null when the design has none. */
  draft: revisionSummarySchema.nullable(),
  /** The draft's parameter cache, from its last import, by name. */
  parameters: z.array(parameterSchema),
  model: z.object({
    state: modelStateSchema,
    /** SHA-256 of the model file as it is now; null when there is none. */
    fileSha256: z.string().nullable(),
  }),
});
export type DesignDetail = z.infer<typeof designDetailSchema>;

/**
 * `POST /api/commands/attachModel`, `multipart/form-data` with two fields: `designCode` and
 * `file`, the `.FCStd`. The file goes to `<design folder>/model/model.FCStd`; a model it replaces
 * is kept in `model/backup/`.
 */
export const attachModelFields = { designCode: 'designCode', file: 'file' } as const;
export const attachModelResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  modelSha256: z.string(),
  byteCount: z.number().int(),
  /** Where the replaced model was kept, relative to the library; null when there was none. */
  replacedModelPath: z.string().nullable(),
});
export type AttachModelResponse = z.infer<typeof attachModelResponseSchema>;

// ---------------------------------------------------------------------------
// Import (roadmap V1.2, FR-61)
// ---------------------------------------------------------------------------

/** `POST /api/commands/importModel`: run the bridge's `import` on the design's model. */
export const importModelRequestSchema = z.object({ designCode: designCodeSchema });
export type ImportModelRequest = z.infer<typeof importModelRequestSchema>;

/** A parameter that differs from the last import: added (no `before`), removed (no `after`) or changed. */
export const parameterChangeSchema = z.object({
  name: z.string(),
  before: parameterValueSchema.nullable(),
  after: parameterValueSchema.nullable(),
});
export type ParameterChange = z.infer<typeof parameterChangeSchema>;

export const importModelResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  modelSha256: z.string(),
  /** `26.3.0`. */
  freecadVersion: z.string(),
  /** True when the model is byte for byte the one imported before: nothing in the plan changed. */
  isModelUnchanged: z.boolean(),
  partCount: z.number().int(),
  unlinkedSolidCount: z.number().int(),
  parameterChanges: z.array(parameterChangeSchema),
});
export type ImportModelResponse = z.infer<typeof importModelResponseSchema>;

// ---------------------------------------------------------------------------
// Reconciliation (roadmap V1.3, guidelines 7.4, FR-61)
// ---------------------------------------------------------------------------

const vector3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** The finished size along the part (guidelines 7.2): sorted ascending, each with its direction. */
export const finishedSizeSchema = z.object({
  sizesMm: vector3Schema,
  axes: z.tuple([vector3Schema, vector3Schema, vector3Schema]),
});
export type FinishedSize = z.infer<typeof finishedSizeSchema>;

/** A centre that moved: how far, and which way (a unit vector in model axes; null when it did not move). */
export const shiftSchema = z.object({
  distanceMm: z.number(),
  direction: vector3Schema.nullable(),
});
export type Shift = z.infer<typeof shiftSchema>;

/** The import hints a part carries (guidelines section 4): read once, at adoption. */
export const importHintsSchema = z.object({
  layer: z.string().nullable(),
  material: z.string().nullable(),
  kind: z.string().nullable(),
  note: z.string().nullable(),
});

/** The object in the model, as FreeCAD names it now: for a person, never identity. */
const inModel = { objectName: z.string(), label: z.string() };

export const reconciledPartSchema = z.object({ code: planObjectCodeSchema, ...inModel });

/** Known part, different shape fingerprint, whatever the placement says. */
export const shapeChangedPartSchema = reconciledPartSchema.extend({
  before: finishedSizeSchema.nullable(),
  after: finishedSizeSchema.nullable(),
  volumeBeforeMm3: z.number().nullable(),
  volumeAfterMm3: z.number().nullable(),
  /** How far its centre moved with the change; null when either centre is unknown. */
  centreShift: shiftSchema.nullable(),
});

/** Known part, same shape, different placement fingerprint. The distance is from the stored centre. */
export const movedPartSchema = reconciledPartSchema.extend({ shift: shiftSchema.nullable() });

/** In the model with an ID the plan does not know: a first import of a model that carries IDs. */
export const partToAdoptSchema = reconciledPartSchema.extend({
  /** The ID exactly as the model carries it, which may not be a part code at all (an empty `CrafterId`). */
  code: z.string(),
  /** Whether the ID is a part code (`P-001`). Only such a part can be adopted. */
  hasValidCode: z.boolean(),
  hints: importHintsSchema,
  /** Why the object is not exactly one valid solid (guidelines 7.1); empty when it is. */
  problems: z.array(z.string()),
  finishedSize: finishedSizeSchema.nullable(),
});

/** A solid with no ID that looks like a part (guidelines 7.4). Never dismissed for good (D8). */
export const unlinkedSolidSchema = z.object({
  ...inModel,
  shapeFingerprint: z.string(),
  finishedSize: finishedSizeSchema.nullable(),
  /** Missing parts whose stored shape fingerprint equals this one's (D9). A suggestion only: a mirror image matches too. */
  suggestedPartCodes: z.array(planObjectCodeSchema),
  /** Other unlinked solids with the same shape: candidates for one identical-part group (guidelines 6.4). */
  sameShapeAs: z.array(z.string()),
});

/** Known to the plan, not in the model. Its record stays until it is reassigned or deleted. */
export const missingPartSchema = z.object({
  code: planObjectCodeSchema,
  /** The object name and label when the part was last reconciled; null if never recorded. */
  lastObjectName: z.string().nullable(),
  lastLabel: z.string().nullable(),
  /** Unlinked solids whose shape fingerprint equals the part's stored one (D9). */
  suggestedSolids: z.array(z.string()),
});

/** Parts in the model with equal shape fingerprints (guidelines 6.4), proposed as identical. */
export const identicalGroupSchema = z.object({
  shapeFingerprint: z.string(),
  codes: z.array(planObjectCodeSchema),
  /** Every member is in the plan and they already share one leader through `same_as_part_id`. */
  isConfirmed: z.boolean(),
});

export const reconciliationSchema = z.discriminatedUnion('status', [
  z.object({
    /** One ID on two or more objects: this overrides every other finding (guidelines 7.4). */
    status: z.literal('stopped'),
    duplicateIds: z.array(duplicateIdSchema),
  }),
  z.object({
    status: z.literal('reconciled'),
    counts: z.object({
      unchanged: z.number().int(),
      shapeChanged: z.number().int(),
      moved: z.number().int(),
      toAdopt: z.number().int(),
      unlinked: z.number().int(),
      missing: z.number().int(),
      identicalGroups: z.number().int(),
    }),
    unchanged: z.array(reconciledPartSchema),
    shapeChanged: z.array(shapeChangedPartSchema),
    moved: z.array(movedPartSchema),
    toAdopt: z.array(partToAdoptSchema),
    unlinked: z.array(unlinkedSolidSchema),
    missing: z.array(missingPartSchema),
    identicalGroups: z.array(identicalGroupSchema),
  }),
]);
export type Reconciliation = z.infer<typeof reconciliationSchema>;
export type ReconciledPart = z.infer<typeof reconciledPartSchema>;
export type ShapeChangedPart = z.infer<typeof shapeChangedPartSchema>;
export type MovedPart = z.infer<typeof movedPartSchema>;
export type PartToAdopt = z.infer<typeof partToAdoptSchema>;
export type UnlinkedSolidFinding = z.infer<typeof unlinkedSolidSchema>;
export type MissingPart = z.infer<typeof missingPartSchema>;
export type IdenticalGroup = z.infer<typeof identicalGroupSchema>;

// "Check my model" (roadmap V1.5, guidelines 7.1): what the import reports about the model itself.
// The bridge owns the meaning of every code (`packages/bridge/README.md`, with suggested wording);
// these are the client's copies. The server assigns the bridge's values to these types, so a code
// or field the bridge adds fails to compile there, and `apps/server/src/model-check.test.ts` fails
// if the two sets of codes differ.

/** Why an object that looks like a piece cannot be a part (roadmap V1 D2). */
export const unsupportedObjectReasons = [
  'link',
  'array',
  'clone',
  'mirror',
  'compound',
  'binder',
  'pattern',
  'several-solids',
  'invalid-shape',
] as const;
export type UnsupportedObjectReason = (typeof unsupportedObjectReasons)[number];

/** An object Crafter cannot use as a part, reported by name so it is never silently missing. */
export const unsupportedObjectSchema = z.object({
  objectName: z.string(),
  label: z.string(),
  typeId: z.string(),
  reason: z.enum(unsupportedObjectReasons),
  /** What it repeats or copies; empty for `pattern`, `several-solids` and `invalid-shape`. */
  sourceObjectNames: z.array(z.string()),
  solidCount: z.number().int(),
});
export type UnsupportedObject = z.infer<typeof unsupportedObjectSchema>;

/** `blocking`: a size, shape or position would be wrong. `warning`: it works, but will surprise. */
export const findingSeverities = ['blocking', 'warning'] as const;
export type FindingSeverity = (typeof findingSeverities)[number];

/** Every "check my model" code. The code fixes the severity and the fields (bridge README). */
export const conventionFindingCodes = [
  'part-no-solid',
  'part-several-solids',
  'part-invalid-shape',
  'id-inside-body',
  'repeat-object-has-id',
  'placed-by-container',
  'no-params-sheet',
  'param-without-alias',
  'param-without-comment',
  'literal-dimension',
  'body-without-solid',
  'unit-system-not-mm',
  'not-at-z-zero',
] as const;
export type ConventionFindingCode = (typeof conventionFindingCodes)[number];

const blocking = z.literal('blocking');
const warning = z.literal('warning');
const partFinding = { severity: blocking, crafterId: z.string(), objectName: z.string() };

/** One model-convention finding, as plain data: the client writes the sentence from `code`. */
export const conventionFindingSchema = z.discriminatedUnion('code', [
  z.object({ code: z.literal('part-no-solid'), ...partFinding }),
  z.object({ code: z.literal('part-several-solids'), ...partFinding }),
  z.object({ code: z.literal('part-invalid-shape'), ...partFinding }),
  z.object({ code: z.literal('id-inside-body'), ...partFinding, bodyName: z.string() }),
  z.object({ code: z.literal('repeat-object-has-id'), ...partFinding }),
  z.object({
    code: z.literal('placed-by-container'),
    severity: blocking,
    crafterId: z.string().nullable(),
    objectName: z.string(),
    containerName: z.string(),
  }),
  z.object({ code: z.literal('no-params-sheet'), severity: warning, sheetNames: z.array(z.string()) }),
  z.object({ code: z.literal('param-without-alias'), severity: warning, cell: z.string() }),
  z.object({
    code: z.literal('param-without-comment'),
    severity: warning,
    alias: z.string(),
    cell: z.string(),
  }),
  z.object({
    code: z.literal('literal-dimension'),
    severity: warning,
    objectName: z.string(),
    property: z.string(),
    valueMm: z.number(),
    aliases: z.array(z.string()),
  }),
  z.object({ code: z.literal('body-without-solid'), severity: warning, objectName: z.string() }),
  z.object({ code: z.literal('unit-system-not-mm'), severity: warning, unitSystem: z.string() }),
  z.object({ code: z.literal('not-at-z-zero'), severity: warning, minZMm: z.number(), maxZMm: z.number() }),
]);
export type ConventionFinding = z.infer<typeof conventionFindingSchema>;

/** What the import reports about the model beyond its parts: the "check my model" list. */
export const modelCheckSchema = z.object({
  /** Sorted by object name. Never parts, never unlinked solids. */
  unsupportedObjects: z.array(unsupportedObjectSchema),
  /** Blocking first, then by code and object. */
  conventionFindings: z.array(conventionFindingSchema),
});
export type ModelCheck = z.infer<typeof modelCheckSchema>;

/**
 * `GET /api/designs/:code/reconciliation`: the last import against the plan, computed on every
 * read and never stored (guidelines 8, rule 5).
 */
export const reconciliationResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  /** The model file against the revision. Anything but `imported` means the findings are of an older file. */
  modelState: modelStateSchema,
  /** SHA-256 of the model the findings come from. */
  importedSha256: z.string(),
  reconciliation: reconciliationSchema,
  /** The import's "check my model" list; null when the import stopped on duplicated IDs, which reports none. */
  modelCheck: modelCheckSchema.nullable(),
});
export type ReconciliationResponse = z.infer<typeof reconciliationResponseSchema>;

/** `POST /api/commands/adoptParts`: take parts found with IDs into the plan. */
export const adoptPartsRequestSchema = z.object({
  designCode: designCodeSchema,
  /** Codes from `toAdopt`; each is adopted with the code it already carries. */
  codes: z.array(planObjectCodeSchema).min(1),
});
export type AdoptPartsRequest = z.infer<typeof adoptPartsRequestSchema>;

export const adoptPartsResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  adopted: z.array(
    z.object({
      code: planObjectCodeSchema,
      layerCode: z.string(),
      kind: partKindSchema,
      materialCode: z.string().nullable(),
    }),
  ),
  /** Hints that did not map, and what was stored instead. The part is adopted all the same. */
  unmapped: z.array(
    z.object({
      code: planObjectCodeSchema,
      field: z.enum(['layer', 'material', 'kind']),
      hint: z.string().nullable(),
      applied: z.string().nullable(),
    }),
  ),
});
export type AdoptPartsResponse = z.infer<typeof adoptPartsResponseSchema>;

// ---------------------------------------------------------------------------
// Reconcile commands that write the model (roadmap V1.7, guidelines 7.3 and 7.4, FR-58, FR-61)
//
// Each stamps the model through the bridge, imports it again and records the result. The order
// of operations and what each failure leaves are in apps/server/README.md.
// ---------------------------------------------------------------------------

/** A FreeCAD object name, as the reconciliation lists it. Never identity: only the stamp's target. */
const objectNameSchema = z.string().min(1).max(200);

/** What a command did to the model file. */
const modelWriteSchema = {
  /** SHA-256 of the model after the stamp and the import that confirmed it. */
  modelSha256: z.string(),
  /** Where the replaced model was kept, relative to the library. */
  modelBackupPath: z.string(),
};

/**
 * `POST /api/commands/confirmUnlinkedSolids`: give unlinked solids part codes, in the order of
 * the list (D10). The codes are the next the design has never handed out.
 */
export const confirmUnlinkedSolidsRequestSchema = z.object({
  designCode: designCodeSchema,
  objectNames: z
    .array(objectNameSchema)
    .min(1)
    .refine((names) => new Set(names).size === names.length, 'each object may be named once'),
});
export type ConfirmUnlinkedSolidsRequest = z.infer<typeof confirmUnlinkedSolidsRequestSchema>;

/** A part an import hint did not map onto, and what was stored instead (as `adoptParts`). */
const unmappedHintSchema = z.object({
  code: planObjectCodeSchema,
  field: z.enum(['layer', 'material', 'kind']),
  hint: z.string().nullable(),
  applied: z.string().nullable(),
});

export const confirmUnlinkedSolidsResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  /** In the order of the request. */
  assigned: z.array(z.object({ objectName: z.string(), code: planObjectCodeSchema })),
  unmapped: z.array(unmappedHintSchema),
  ...modelWriteSchema,
});
export type ConfirmUnlinkedSolidsResponse = z.infer<typeof confirmUnlinkedSolidsResponseSchema>;

/**
 * `POST /api/commands/reassignPart`: a part missing from the model takes an unlinked solid as its
 * geometry (D9: any unlinked solid; a suggestion is only a suggestion). The record stays.
 */
export const reassignPartRequestSchema = z.object({
  designCode: designCodeSchema,
  code: planObjectCodeSchema,
  objectName: objectNameSchema,
});
export type ReassignPartRequest = z.infer<typeof reassignPartRequestSchema>;

export const reassignPartResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  code: planObjectCodeSchema,
  objectName: z.string(),
  ...modelWriteSchema,
});
export type ReassignPartResponse = z.infer<typeof reassignPartResponseSchema>;

/**
 * `POST /api/commands/deletePart`: the part's record leaves the draft. A part still in the model
 * also loses its ID there, or it would come back as "to adopt". Its code is never handed out again.
 */
export const deletePartRequestSchema = z.object({ designCode: designCodeSchema, code: planObjectCodeSchema });
export type DeletePartRequest = z.infer<typeof deletePartRequestSchema>;

export const deletePartResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  code: planObjectCodeSchema,
  /** The object the ID was cleared from; null for a part that was missing from the model. */
  clearedObjectName: z.string().nullable(),
  /** Null when the model was not written. */
  modelSha256: z.string().nullable(),
  modelBackupPath: z.string().nullable(),
});
export type DeletePartResponse = z.infer<typeof deletePartResponseSchema>;

/**
 * `POST /api/commands/resolveDuplicateId`: for an import stopped on duplicated IDs (guidelines
 * 7.4, D7), the object that keeps one code; the ID is cleared from every other object carrying it.
 * One code per call; the import stays stopped while any other remains.
 */
export const resolveDuplicateIdRequestSchema = z.object({
  designCode: designCodeSchema,
  /** As the stop reports it; any text, since a duplicated ID need not be a part code. */
  crafterId: z.string().max(200),
  keepObjectName: objectNameSchema,
});
export type ResolveDuplicateIdRequest = z.infer<typeof resolveDuplicateIdRequestSchema>;

export const resolveDuplicateIdResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  crafterId: z.string(),
  keptObjectName: z.string(),
  clearedObjectNames: z.array(z.string()),
  /** What the import after the stamp still found duplicated; empty when the import went through. */
  remainingDuplicates: z.array(duplicateIdSchema),
  ...modelWriteSchema,
});
export type ResolveDuplicateIdResponse = z.infer<typeof resolveDuplicateIdResponseSchema>;
