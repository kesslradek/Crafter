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
