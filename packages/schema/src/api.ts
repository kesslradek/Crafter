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
  lookupCodeSchema,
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
  // Part records, materials and the cut list (roadmap V1.9, V1.10).
  /** No material has the code in the request (404). */
  'material-not-found',
  /** `createMaterial`: a material with this name exists, case and spaces ignored (409). */
  'material-name-taken',
  /** The part follows another in an identical group and has no record of its own: edit the leader (409). */
  'part-is-follower',
  /** The part is not in the last import, or has no solid, so it has no measured size (409). */
  'no-geometry',
  /** Grain direction applies only to a made part whose material is a wood (D16), and not to a length-only part (409). */
  'grain-not-applicable',
  /** The direction is not parallel to any of the part's three measured directions, within 1° (409). */
  'not-a-part-direction',
  /** Rough size applies only to a made part whose material is a wood (D16) (409). */
  'rough-size-not-applicable',
  /** The grain is not known yet, so the length cannot be told from the width: choose the grain first (409). */
  'grain-not-determined',
  /** A rough size smaller than the finished size in some direction (409). `roughSizeConflicts` says where. */
  'rough-smaller-than-finished',
  /** A length source on a part whose box is its size (D14): its length is measured (409). */
  'box-is-its-size',
  /** No parameter of the last import has this name (409). */
  'parameter-not-found',
  /** The parameter is not a length: it is in degrees or has no unit (409). */
  'parameter-not-a-length',
  /** `confirmIdenticalGroup`: the parts do not share one shape in the last import (409). `issues` lists them. */
  'not-identical',
  /** `confirmIdenticalGroup`: a part already belongs to another group (409). `issues` lists them. */
  'already-grouped',
  /** `splitFromIdenticalGroup`: the part is in no identical group (409). */
  'not-grouped',
  /** The library's `settings.json` cannot be read or does not have the expected shape (422). */
  'settings-invalid',
  /** No layer has the code in the request: it is none of the six fixed layers (404). */
  'layer-not-found',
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
  /** With `rough-smaller-than-finished`: each direction where the rough size is smaller, with both figures. */
  roughSizeConflicts: z
    .array(
      z.object({
        direction: z.enum(['thickness', 'width', 'length']),
        roughMm: z.number(),
        finishedMm: z.number(),
      }),
    )
    .optional(),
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
  /**
   * When that model was last imported (`revision.imported_at`, as `lastImportSchema.importedAt`);
   * null until it is imported, and for an import recorded before migration 0005.
   */
  importedAt: z.string().nullable(),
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
  design: designSummarySchema.extend({
    roomConditions: z.string().nullable(),
    /** The target moisture content of the wood, per cent (D5, D21); null until the owner sets it. */
    targetMoistureContentPct: z.number().nullable(),
  }),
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

/** Known part, same shape and placement: nothing to do. Its finished size now, for a person to recognise it. */
export const unchangedPartSchema = reconciledPartSchema.extend({
  finishedSize: finishedSizeSchema.nullable(),
});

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
export const movedPartSchema = reconciledPartSchema.extend({
  shift: shiftSchema.nullable(),
  /** Its finished size now, unchanged by the move. */
  finishedSize: finishedSizeSchema.nullable(),
});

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
  /** FreeCAD's type of the object, `Part::Box`: for a person to tell solids apart, never identity. */
  typeId: z.string(),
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
  /** Its finished size when it was last reconciled; null if never recorded or it had no solid. */
  lastFinishedSize: finishedSizeSchema.nullable(),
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
    unchanged: z.array(unchangedPartSchema),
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
export type UnchangedPart = z.infer<typeof unchangedPartSchema>;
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
 * The last import a read describes. `importedAt` is when the revision's model was last imported
 * (`revision.imported_at`, UTC ISO 8601, made by the server): by `importModel`, or by the import a
 * reconcile command runs after its stamp. Importing the same bytes again records nothing, so it
 * stays the time those bytes were first read. Null for an import recorded before Crafter kept the
 * time (migration 0005). When the last import stopped on duplicated IDs, it is the time of the
 * import before, the one the plan last recorded.
 */
export const lastImportSchema = z.object({
  importedAt: z.string().nullable(),
  /** `26.3.0`; null when no import has been recorded. */
  freecadVersion: z.string().nullable(),
  /** The model file's name: `model.FCStd`. */
  modelFileName: z.string(),
  /** Shape objects without an ID that are not unlinked solids; null when the import stopped. */
  helperCount: z.number().int().nullable(),
  /** Cells read from the `Params` sheet; null when the import stopped. */
  parameterCount: z.number().int().nullable(),
  /** Objects FreeCAD marked as not up to date when the file was read (their shape is as last saved). */
  staleObjectNames: z.array(z.string()),
});
export type LastImport = z.infer<typeof lastImportSchema>;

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
  /** The facts of the last import, for the screen's head (roadmap V1.7). */
  lastImport: lastImportSchema,
  /**
   * The codes the unlinked solids would get, in the order of `reconciliation.unlinked`, if all
   * were confirmed now: the next the design has never handed out (D10). Confirming a subset or
   * another order hands out the same codes in the order confirmed. Empty when nothing is unlinked.
   */
  nextPartCodes: z.array(planObjectCodeSchema),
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
export const confirmUnlinkedSolidsRequestSchema = z
  .object({
    designCode: designCodeSchema,
    objectNames: z
      .array(objectNameSchema)
      .min(1)
      .refine((names) => new Set(names).size === names.length, 'each object may be named once'),
    /**
     * The layer each new part goes on, by object name (FR-31, FR-37): the owner's choice on the
     * reconcile screen. A solid not named here goes where its import hint maps, else on `wood`, as
     * `adoptParts` places a part. Every key must be one of `objectNames`.
     */
    layerCodes: z.record(objectNameSchema, lookupCodeSchema).optional(),
  })
  .refine(
    (request) => Object.keys(request.layerCodes ?? {}).every((name) => request.objectNames.includes(name)),
    'a layer may be given only for a solid being confirmed',
  );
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

// ---------------------------------------------------------------------------
// The part's record (roadmap V1.9, FR-04, FR-56, FR-60; D12 to D17, D22)
//
// What the panel shows: the facts that come from the model (measured at each import, never typed),
// the owner's record (kept by Crafter, never written to the model), and what follows from both,
// worked out by `@crafter/domain` on every read and never stored.
// ---------------------------------------------------------------------------

/**
 * What a part still needs before it can be cut (a closed set, in this order). Only a part on the
 * cut list (kind "made", D13) needs anything; a bought or natural part needs nothing in V1.
 * - `kind-not-set`: no kind. The schema gives every part that is not a follower a kind, so the
 *   server cannot produce this today; it is here so the rules are total.
 * - `no-geometry`: not in the last import, or not one solid, so there is no measured size.
 * - `no-material`: no material chosen.
 * - `grain-not-chosen`: a wood whose longest side is less than twice the next (D17).
 * - `grain-to-choose-again`: the direction chosen before is none of the part's directions now.
 * - `no-length`: the box is not the size (D14) and no length source is chosen.
 * - `length-parameter-missing`: the chosen parameter is gone from the model, or not a length.
 * - `rough-size-too-small`: the rough size entered is smaller than the finished size now.
 * - `group-shapes-differ`: a member of the identical group no longer has the leader's shape.
 */
export const partCompletenessReasons = [
  'kind-not-set',
  'no-geometry',
  'no-material',
  'grain-not-chosen',
  'grain-to-choose-again',
  'no-length',
  'length-parameter-missing',
  'rough-size-too-small',
  'group-shapes-differ',
] as const;
export type PartCompletenessReason = (typeof partCompletenessReasons)[number];
export const partCompletenessReasonSchema = z.enum(partCompletenessReasons);

/** A material as a part or a cut list row names it. */
export const materialRefSchema = z.object({ code: z.string(), name: z.string(), isWood: z.boolean() });
export type MaterialRef = z.infer<typeof materialRefSchema>;

/**
 * Which way the grain runs, as worked out from the record and the model (D16, D17):
 * - `not-applicable`: not a made part (`not-made`) or its material is not a wood (`not-wood`);
 * - `material-unknown`: a made part with no material yet, so whether grain applies is not known;
 * - `no-geometry`: grain applies, but the part has no measured size;
 * - `along-length`: a part whose box is not its size (D14): the grain runs along its length;
 * - `default`: no choice made, and the longest side is at least twice the next: it is trusted;
 * - `chosen`: the owner's choice, matched to one of the three current directions;
 * - `to-choose`: no choice made and the longest side is less than twice the next (D17);
 * - `to-choose-again`: the stored choice matches none of the current directions.
 * `sizeIndex` is the index into the finished size's `sizesMm` and `axes` of the import read.
 */
export const grainSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('not-applicable'), why: z.enum(['not-made', 'not-wood']) }),
  z.object({ state: z.literal('material-unknown') }),
  z.object({ state: z.literal('no-geometry') }),
  z.object({ state: z.literal('along-length') }),
  z.object({
    state: z.literal('default'),
    sizeIndex: z.number().int().min(0).max(2),
    direction: vector3Schema,
    lengthMm: z.number(),
  }),
  z.object({
    state: z.literal('chosen'),
    sizeIndex: z.number().int().min(0).max(2),
    direction: vector3Schema,
    lengthMm: z.number(),
  }),
  z.object({ state: z.literal('to-choose') }),
  z.object({ state: z.literal('to-choose-again'), storedDirection: vector3Schema }),
]);
export type Grain = z.infer<typeof grainSchema>;

/**
 * The finished size as the cut list gives it:
 * - `measured`: thickness × width × length. The length runs with the grain (`grain`), or, where grain
 *   does not apply or is not known to apply, it is the longest side (`longest`). Thickness is the
 *   smaller of the other two, so a length can be shorter than the width;
 * - `unordered`: grain applies and is not known: the three sizes smallest to largest, no length named;
 * - `length-only`: the box is not the size (D14); the length comes from a parameter of the model or
 *   was typed (shown as typed wherever it shows);
 * - `no-length`: the box is not the size and nothing gives a length;
 * - `no-geometry`: no measured size.
 */
export const finishedDimensionsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('measured'),
    thicknessMm: z.number(),
    widthMm: z.number(),
    lengthMm: z.number(),
    lengthAlong: z.enum(['grain', 'longest']),
  }),
  z.object({ kind: z.literal('unordered'), sizesMm: vector3Schema }),
  z.object({
    kind: z.literal('length-only'),
    lengthMm: z.number(),
    source: z.enum(['parameter', 'typed']),
    /** The parameter's name with `source: 'parameter'`, else null. */
    parameterName: z.string().nullable(),
    /** The box, which is not the size: for a person to see why. */
    boxSizesMm: vector3Schema,
  }),
  z.object({ kind: z.literal('no-length'), boxSizesMm: vector3Schema }),
  z.object({ kind: z.literal('no-geometry') }),
]);
export type FinishedDimensions = z.infer<typeof finishedDimensionsSchema>;

/** A rough size as the owner entered it: thickness × width × length, length along the grain. */
export const roughSizeSchema = z.object({
  thicknessMm: z.number().positive(),
  widthMm: z.number().positive(),
  lengthMm: z.number().positive(),
});
export type RoughSize = z.infer<typeof roughSizeSchema>;

/** One direction where a rough size is smaller than the finished size. */
export const roughSizeConflictSchema = z.object({
  direction: z.enum(['thickness', 'width', 'length']),
  roughMm: z.number(),
  finishedMm: z.number(),
});
export type RoughSizeConflict = z.infer<typeof roughSizeConflictSchema>;

/**
 * The rough size (D16): `not-applicable` off a made wood part, `material-unknown` on a made part
 * with no material, else `not-entered` (which is not incomplete) or `entered`, with every direction
 * where it is now smaller than the finished size.
 */
export const roughSizeStateSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('not-applicable') }),
  z.object({ state: z.literal('material-unknown') }),
  z.object({ state: z.literal('not-entered') }),
  z.object({
    state: z.literal('entered'),
    size: roughSizeSchema,
    conflicts: z.array(roughSizeConflictSchema),
  }),
]);
export type RoughSizeState = z.infer<typeof roughSizeStateSchema>;

/**
 * Where the length comes from (D14). `isBoxTheSize` is false when the solid fills less than a tenth
 * of its box (`boxFillRatio`): a band, a ring or a bent strip, whose box is a footprint, not a size.
 * `source`: `box` (measured), `parameter`, `typed`, or `none` (the box is not the size and nothing
 * gives a length).
 */
export const lengthSourceSchema = z.object({
  isBoxTheSize: z.boolean(),
  /** Volume over the product of the three finished sizes; null without a measured solid. */
  boxFillRatio: z.number().nullable(),
  source: z.enum(['box', 'parameter', 'typed', 'none']),
  parameterName: z.string().nullable(),
  typedLengthMm: z.number().nullable(),
});
export type LengthSource = z.infer<typeof lengthSourceSchema>;

/** What the record and the model give together. Computed on every read, never stored. */
export const resolvedPartSchema = z.object({
  /** D16: grain and rough size apply (a made part whose material is a wood). */
  hasGrainAndRoughSize: z.boolean(),
  grain: grainSchema,
  dimensions: finishedDimensionsSchema,
  roughSize: roughSizeStateSchema,
  lengthSource: lengthSourceSchema,
  /** Values the record holds that do not apply now, so are ignored and kept (D16, D14). */
  ignoredValues: z.array(z.enum(['grain-direction', 'rough-size', 'length-source'])),
  /** Empty when the part is complete; in the order of `partCompletenessReasons`. */
  missing: z.array(partCompletenessReasonSchema),
  isComplete: z.boolean(),
});
export type ResolvedPart = z.infer<typeof resolvedPartSchema>;

/** How a part stands against the last import (guidelines 7.4), for the model view and the panel. */
export const partModelStates = ['unchanged', 'shape-changed', 'moved', 'missing'] as const;
export type PartModelState = (typeof partModelStates)[number];

/** Codes as a cut list row or a list names them: one, a range of three or more consecutive codes, or a list. */
export const codesLabelSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('single'), code: z.string() }),
  z.object({ kind: z.literal('range'), firstCode: z.string(), lastCode: z.string() }),
  z.object({ kind: z.literal('list'), codes: z.array(z.string()) }),
]);
export type CodesLabel = z.infer<typeof codesLabelSchema>;

/** One row of the cut list (FR-05): an identical group, or a part on its own. */
export const cutListRowSchema = z.object({
  /** The part whose record the row uses: the group's leader. */
  leaderCode: z.string(),
  /** Every part of the row, in code order. */
  codes: z.array(z.string()),
  codesLabel: codesLabelSchema,
  quantity: z.number().int().min(1),
  /** The group's name: what its members' names in the model share, else the leader's with a count (`groupName` in `@crafter/domain`). */
  name: z.string(),
  material: materialRefSchema.nullable(),
  dimensions: finishedDimensionsSchema,
  roughSize: roughSizeStateSchema,
  grain: grainSchema,
  /**
   * D25: identical groups (two or more parts) with the same finished size and another shape, by
   * their leader and codes. "Same size, other shape": the ring segment with the cable hole.
   */
  sameSizeOtherShapeAs: z.array(z.object({ leaderCode: z.string(), codesLabel: codesLabelSchema })),
  missing: z.array(partCompletenessReasonSchema),
  isComplete: z.boolean(),
});
export type CutListRow = z.infer<typeof cutListRowSchema>;

/**
 * A heading of the cut list: a wood at one thickness (`thicknessMm` null for rows with no
 * thickness), another material, or the rows with no material yet.
 */
export const cutListGroupHeadingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('wood'), material: materialRefSchema, thicknessMm: z.number().nullable() }),
  z.object({ kind: z.literal('material'), material: materialRefSchema }),
  z.object({ kind: z.literal('no-material') }),
]);

/** A part not on the cut list (D13), once per identical group: bought or natural, with why. */
export const notOnCutListSchema = z.object({
  leaderCode: z.string(),
  codes: z.array(z.string()),
  codesLabel: codesLabelSchema,
  quantity: z.number().int().min(1),
  name: z.string(),
  kind: z.enum(['bought', 'natural']),
  /** The measured box, smallest to largest; null without one. */
  sizesMm: vector3Schema.nullable(),
});
export type NotOnCutList = z.infer<typeof notOnCutListSchema>;

/**
 * The cut list (FR-05, D13, D18, D25), worked out from the parts on every read. Groups: woods first,
 * by name, then by thickness, thickest first; then other materials by name; then the rows with no
 * material. Rows in a group: by width, narrowest first, then by length, longest first, then by code.
 * `counts.onListPartCount + counts.notOnListPartCount = counts.partCount`, the parts of the draft.
 */
export const cutListSchema = z.object({
  /** One value for the design (D5); null until set, and then the list says so (D21). */
  targetMoistureContentPct: z.number().nullable(),
  groups: z.array(
    z.object({
      heading: cutListGroupHeadingSchema,
      pieceCount: z.number().int(),
      rows: z.array(cutListRowSchema),
    }),
  ),
  notOnList: z.array(notOnCutListSchema),
  counts: z.object({
    partCount: z.number().int(),
    onListPartCount: z.number().int(),
    notOnListPartCount: z.number().int(),
    rowCount: z.number().int(),
    incompleteRowCount: z.number().int(),
  }),
  /** How many rows miss each thing, for the summary; only reasons that occur. */
  incompleteReasons: z.array(z.object({ reason: partCompletenessReasonSchema, rowCount: z.number().int() })),
  /** What the list as a whole misses: the target moisture content, when a wood is on it. */
  listReasons: z.array(z.literal('moisture-content-not-set')),
  /** No incomplete row and nothing in `listReasons`. An incomplete list may still be printed (D18). */
  isComplete: z.boolean(),
});
export type CutList = z.infer<typeof cutListSchema>;

/** A parameter of the last import that can give a length (D14): one in millimetres. */
export const lengthParameterSchema = z.object({
  name: z.string(),
  valueMm: z.number(),
  comment: z.string().nullable(),
});

/** The import hints the part carries in the model now (guidelines 4): for a person; never applied again. */
const hintsNowSchema = importHintsSchema.nullable();

/** The part as the model shows it in the last import. */
const fromModelSchema = z.object({
  objectName: z.string(),
  label: z.string(),
  finishedSize: finishedSizeSchema.nullable(),
  volumeMm3: z.number().nullable(),
  shapeFingerprint: z.string().nullable(),
  hints: hintsNowSchema,
});

/** `GET /api/designs/:code/parts/:partCode` and the answer to every command on one part. */
export const partRecordResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  /** The model file against the last import: anything but `imported` means the model facts are of an older file. */
  modelState: modelStateSchema,
  part: z.object({
    code: planObjectCodeSchema,
    layerCode: z.string(),
    modelState: z.enum(partModelStates),
    /** As the last import found it; null when the part is missing from the model. */
    fromModel: fromModelSchema.nullable(),
    /** What the plan stored when it last took note of the part (`part_geometry`): "last seen". */
    lastSeen: z
      .object({
        objectName: z.string(),
        label: z.string(),
        finishedSize: finishedSizeSchema.nullable(),
        recordedAt: z.string(),
      })
      .nullable(),
    /**
     * The owner's record. For a follower it is its leader's (`isOwn: false`): a follower has no
     * record of its own (guidelines 6.4).
     */
    record: z.object({
      isOwn: z.boolean(),
      kind: partKindSchema.nullable(),
      material: materialRefSchema.nullable(),
      /** As stored, in model axes of the part whose record it is; null when not chosen. */
      grainDirection: vector3Schema.nullable(),
      roughSize: roughSizeSchema.nullable(),
      lengthParameterName: z.string().nullable(),
      typedLengthMm: z.number().nullable(),
    }),
    resolved: resolvedPartSchema,
    group: z.object({
      /** `leader` of a confirmed group, `follower` in one, or `none`. */
      role: z.enum(['leader', 'follower', 'none']),
      leaderCode: z.string().nullable(),
      /** The confirmed group's members, leader first then by code; empty for `none`. */
      memberCodes: z.array(z.string()),
      /** D22: split out of a group once, so not proposed again. */
      isStandingAlone: z.boolean(),
      /** The proposal this part is in, if any: same shape in the last import. */
      proposal: z
        .object({
          codes: z.array(z.string()),
          /** The confirmed group the proposal would join, by its leader; null for a new group. */
          joinsLeaderCode: z.string().nullable(),
        })
        .nullable(),
    }),
    /** The cut list row the part is in; null when it is not on the list. */
    cutListRow: cutListRowSchema.nullable(),
    /** Why it is not on the cut list, when it is not. */
    notOnCutList: notOnCutListSchema.nullable(),
  }),
  /** Parameters of the last import in millimetres: the choices for a length source (D14). */
  lengthParameters: z.array(lengthParameterSchema),
});
export type PartRecordResponse = z.infer<typeof partRecordResponseSchema>;

/** `GET /api/designs/:code/parts`: every part of the draft for the model view and its list. */
export const designPartsResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  modelState: modelStateSchema,
  /** SHA-256 of the model the findings come from. */
  importedSha256: z.string(),
  parts: z.array(
    z.object({
      code: planObjectCodeSchema,
      /** The object in the model now, or when last seen for a missing part; null if never recorded. */
      objectName: z.string().nullable(),
      label: z.string().nullable(),
      layerCode: z.string(),
      /** The part's kind, or its leader's for a follower. */
      kind: partKindSchema.nullable(),
      material: materialRefSchema.nullable(),
      modelState: z.enum(partModelStates),
      /** The leader's code for a follower; null otherwise. */
      sameAsCode: z.string().nullable(),
      /** Whether `parts.glb` has a node named by this code: in the model with a solid. */
      hasMesh: z.boolean(),
      missing: z.array(partCompletenessReasonSchema),
      isComplete: z.boolean(),
    }),
  ),
  /** Solids with no ID (D24): `parts.glb` has a node for each, marked as unlinked. */
  unlinkedSolids: z.array(z.object({ objectName: z.string(), label: z.string() })),
  /** Identical groups proposed from the last import (guidelines 6.4, D22). */
  identicalProposals: z.array(
    z.object({
      shapeFingerprint: z.string(),
      codes: z.array(z.string()),
      joinsLeaderCode: z.string().nullable(),
    }),
  ),
});
export type DesignPartsResponse = z.infer<typeof designPartsResponseSchema>;

/** One material of the library: a seeded wood with its properties, or one the owner added (D12). */
export const materialSchema = z.object({
  code: lookupCodeSchema,
  name: z.string(),
  isWood: z.boolean(),
  /** When the owner added it; null for a seeded wood. */
  addedAt: z.string().nullable(),
  latinName: z.string().nullable(),
  czechName: z.string().nullable(),
  isCommon: z.boolean().nullable(),
  densityKgM3: z.number().nullable(),
  hardnessKn: z.number().nullable(),
  steamBendingRating: z.number().int().nullable(),
  outdoorRating: z.number().int().nullable(),
  durabilityClassMin: z.number().int().nullable(),
  durabilityClassMax: z.number().int().nullable(),
  outdoorNote: z.string().nullable(),
  cautionNote: z.string().nullable(),
  typicalUses: z.array(z.string()),
});
export type Material = z.infer<typeof materialSchema>;

/** `GET /api/materials`: the woods by name, then the owner's materials by name. */
export const materialListSchema = z.object({ ok: z.literal(true), materials: z.array(materialSchema) });
export type MaterialList = z.infer<typeof materialListSchema>;

/** `GET /api/designs/:code/cut-list`. */
export const cutListResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  modelState: modelStateSchema,
  importedSha256: z.string(),
  /** When the model the sizes come from was imported (`lastImportSchema.importedAt`); null if not recorded. */
  importedAt: z.string().nullable(),
  cutList: cutListSchema,
});
export type CutListResponse = z.infer<typeof cutListResponseSchema>;

/**
 * `GET /api/designs/:code/cut-list/print`: the cut list and its title block (FR-01, D3, D18, D20).
 * The browser lays the sheets out and prints them, so sheet numbers are the print page's.
 */
export const cutListPrintResponseSchema = cutListResponseSchema.extend({
  titleBlock: z.object({
    document: z.literal('Cut list'),
    designCode: designCodeSchema,
    designName: z.string(),
    revisionNumber: z.number().int(),
    revisionStatus: revisionStatusSchema,
    /** A draft prints with "Draft" on every sheet. */
    isDraft: z.boolean(),
    /** Created by the server at the moment of the request, UTC ISO 8601. */
    issuedAt: z.string(),
    /** The library's author (D20); null until set, and then the print page asks for it. */
    author: z.string().nullable(),
    units: z.literal('mm'),
    modelFileName: z.string(),
    /** D18: an incomplete list may be printed; the sheet and the title block say so. */
    isIncomplete: z.boolean(),
    rowCount: z.number().int(),
    incompleteRowCount: z.number().int(),
  }),
});
export type CutListPrintResponse = z.infer<typeof cutListPrintResponseSchema>;

/** `GET /api/settings/author`: the one name in the library's `settings.json` (D20). */
export const authorResponseSchema = z.object({ ok: z.literal(true), author: z.string().nullable() });
export type AuthorResponse = z.infer<typeof authorResponseSchema>;

// Commands on one part. Each is one named action; there is no generic "update part" (guidelines 8).

const partRef = { designCode: designCodeSchema, code: planObjectCodeSchema };

/** `POST /api/commands/setPartMaterial`: a material by code, or null for none. */
export const setPartMaterialRequestSchema = z.object({
  ...partRef,
  materialCode: lookupCodeSchema.nullable(),
});
export type SetPartMaterialRequest = z.infer<typeof setPartMaterialRequestSchema>;

/** `POST /api/commands/setPartKind`. */
export const setPartKindRequestSchema = z.object({ ...partRef, kind: partKindSchema });
export type SetPartKindRequest = z.infer<typeof setPartKindRequestSchema>;

/**
 * `POST /api/commands/setPartLayer` (FR-31, FR-37): the layer the part is on, one of the six fixed
 * layers by code. A follower in an identical group is on its leader's layer: the command is
 * refused on a follower (`part-is-follower`), and on a leader moves the whole group.
 */
export const setPartLayerRequestSchema = z.object({ ...partRef, layerCode: lookupCodeSchema });
export type SetPartLayerRequest = z.infer<typeof setPartLayerRequestSchema>;

const finite = z.number().refine(Number.isFinite, 'must be a finite number');

/**
 * `POST /api/commands/setGrainDirection`: one of the three directions the import reports for the
 * part (D17), as a vector in model axes; either sign. Null clears the choice (back to the default).
 */
export const setGrainDirectionRequestSchema = z.object({
  ...partRef,
  direction: z.tuple([finite, finite, finite]).nullable(),
});
export type SetGrainDirectionRequest = z.infer<typeof setGrainDirectionRequestSchema>;

/** `POST /api/commands/setRoughSize`: thickness × width × length with the length along the grain, or null. */
export const setRoughSizeRequestSchema = z.object({
  ...partRef,
  roughSize: z
    .object({
      thicknessMm: finite.pipe(z.number().positive()),
      widthMm: finite.pipe(z.number().positive()),
      lengthMm: finite.pipe(z.number().positive()),
    })
    .nullable(),
});
export type SetRoughSizeRequest = z.infer<typeof setRoughSizeRequestSchema>;

/**
 * `POST /api/commands/setLengthSource` (D14): the box (clears both), a parameter of the model by
 * name, or a typed length, which is shown as typed wherever it shows.
 */
export const setLengthSourceRequestSchema = z.object({
  ...partRef,
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('box') }),
    z.object({ kind: z.literal('parameter'), parameterName: z.string().trim().min(1).max(200) }),
    z.object({ kind: z.literal('typed'), lengthMm: finite.pipe(z.number().positive()) }),
  ]),
});
export type SetLengthSourceRequest = z.infer<typeof setLengthSourceRequestSchema>;

/**
 * `POST /api/commands/confirmIdenticalGroup` (guidelines 6.4): parts of one shape become one group.
 * The leader is the part among them that already leads a group, else the lowest code. The others
 * follow it and lose their own record.
 */
export const confirmIdenticalGroupRequestSchema = z.object({
  designCode: designCodeSchema,
  codes: z
    .array(planObjectCodeSchema)
    .min(2)
    .refine((codes) => new Set(codes).size === codes.length, 'each part may be named once'),
});
export type ConfirmIdenticalGroupRequest = z.infer<typeof confirmIdenticalGroupRequestSchema>;

export const confirmIdenticalGroupResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  leaderCode: planObjectCodeSchema,
  /** Every follower of the group now, in code order. */
  followerCodes: z.array(planObjectCodeSchema),
});
export type ConfirmIdenticalGroupResponse = z.infer<typeof confirmIdenticalGroupResponseSchema>;

/**
 * `POST /api/commands/splitFromIdenticalGroup` (D22): the part leaves its group, keeps a record of
 * its own (a copy of the leader's, without the rough size) and is marked as standing alone. When
 * the leader leaves, the next member by code leads and takes the record.
 */
export const splitFromIdenticalGroupRequestSchema = z.object(partRef);
export type SplitFromIdenticalGroupRequest = z.infer<typeof splitFromIdenticalGroupRequestSchema>;

export const splitFromIdenticalGroupResponseSchema = z.object({
  ok: z.literal(true),
  designCode: designCodeSchema,
  code: planObjectCodeSchema,
  /** The group's leader afterwards; null when no group is left (one member remained). */
  leaderCode: planObjectCodeSchema.nullable(),
  followerCodes: z.array(planObjectCodeSchema),
});
export type SplitFromIdenticalGroupResponse = z.infer<typeof splitFromIdenticalGroupResponseSchema>;

/** `POST /api/commands/createMaterial` (D12): a name, and a density if known. Never a wood. */
export const createMaterialRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  densityKgM3: finite.pipe(z.number().positive()).nullish(),
});
export type CreateMaterialRequest = z.input<typeof createMaterialRequestSchema>;

export const createMaterialResponseSchema = z.object({ ok: z.literal(true), material: materialSchema });
export type CreateMaterialResponse = z.infer<typeof createMaterialResponseSchema>;

/**
 * `POST /api/commands/updateDesignDetails` (FR-02, D21): the intended use, the room conditions and
 * the target moisture content, all three at once; null or empty clears one. Answers as
 * `GET /api/designs/:code`.
 */
export const updateDesignDetailsRequestSchema = z.object({
  designCode: designCodeSchema,
  intendedUse: optionalText(2000),
  roomConditions: optionalText(2000),
  targetMoistureContentPct: finite.pipe(z.number().min(3).max(30)).nullable(),
});
export type UpdateDesignDetailsRequest = z.input<typeof updateDesignDetailsRequestSchema>;

/** `POST /api/commands/setAuthor` (D20): the name printed in every title block. */
export const setAuthorRequestSchema = z.object({ name: z.string().trim().min(1).max(200) });
export type SetAuthorRequest = z.infer<typeof setAuthorRequestSchema>;
