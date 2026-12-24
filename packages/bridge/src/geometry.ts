/**
 * `geometry.json`, written by the `import` job into the design's `derived/` folder.
 * Millimetres, FreeCAD axes (Z up). Every length carries its unit in its name.
 */
import { z } from 'zod';

export const geometrySchemaVersion = 1;

const vectorMm = z.tuple([z.number(), z.number(), z.number()]);

/** Axis-aligned box in the model's axes. */
const axisAlignedBoxSchema = z.object({
  minMm: vectorMm,
  maxMm: vectorMm,
  sizeMm: vectorMm,
});

/** What a shape measures. Present whenever the shape has at least one solid. */
export const measuresSchema = z.object({
  volumeMm3: z.number(),
  areaMm2: z.number(),
  solidCount: z.number().int(),
  faceCount: z.number().int(),
  edgeCount: z.number().int(),
  /** Centre of mass, or null when the solids have no volume. */
  centreMm: vectorMm.nullable(),
  axisAlignedBox: axisAlignedBoxSchema,
});

/** Why a part is not exactly one valid solid (guidelines 7.1). */
export const partProblemSchema = z.enum(['no-shape', 'no-solid', 'several-solids', 'invalid-shape']);

/** Import hints carried by the model (guidelines section 4): read once, never authoritative. */
const hintsSchema = z.object({
  layer: z.string().nullable(),
  material: z.string().nullable(),
  kind: z.string().nullable(),
  note: z.string().nullable(),
});

export const partSchema = z.object({
  crafterId: z.string(),
  objectName: z.string(),
  label: z.string(),
  typeId: z.string(),
  /** Empty when the part is exactly one valid solid. */
  problems: z.array(partProblemSchema),
  hints: hintsSchema,
  /** Null when the object has no solid at all. */
  measures: measuresSchema.nullable(),
  /** Same for congruent parts wherever they sit; changes when the shape changes (G2). */
  shapeFingerprint: z.string().nullable(),
  /** Changes when the part moves or turns (G2). */
  placementFingerprint: z.string().nullable(),
});

/** A solid with no `CrafterId` that looks like a part (guidelines 7.4, roadmap G3). */
export const unlinkedSolidSchema = z.object({
  objectName: z.string(),
  label: z.string(),
  typeId: z.string(),
  measures: measuresSchema,
  shapeFingerprint: z.string(),
});

/** An aliased cell of the `Params` sheet. `value` is in `unit`; null for text or an unknown unit. */
export const parameterSchema = z.object({
  alias: z.string(),
  cell: z.string(),
  value: z.number().nullable(),
  /** `mm`, `mm^2`, `mm^3`, `deg`, `kg`, `s`; null for a plain number. */
  unit: z.string().nullable(),
  /** Column C of the same row. */
  comment: z.string().nullable(),
});

export const geometrySchema = z.object({
  schemaVersion: z.literal(geometrySchemaVersion),
  model: z.object({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    fileName: z.string(),
    documentName: z.string(),
    objectCount: z.number().int(),
  }),
  freecad: z.object({ version: z.array(z.string()), majorMinor: z.string() }),
  parts: z.array(partSchema),
  unlinkedSolids: z.array(unlinkedSolidSchema),
  /** Shape objects with no `CrafterId` that are not listed as unlinked. */
  helperCount: z.number().int(),
  /** Objects whose state was not up to date when the file was opened. */
  staleObjectNames: z.array(z.string()),
  parameters: z.array(parameterSchema),
});

export type Geometry = z.infer<typeof geometrySchema>;
export type Part = z.infer<typeof partSchema>;
export type PartProblem = z.infer<typeof partProblemSchema>;
export type Measures = z.infer<typeof measuresSchema>;
export type UnlinkedSolid = z.infer<typeof unlinkedSolidSchema>;
export type Parameter = z.infer<typeof parameterSchema>;
