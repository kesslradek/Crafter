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

/** A unit vector in the model's axes. */
const direction = z.tuple([z.number(), z.number(), z.number()]);

/** How the frame of the finished size was found (spike S2). */
export const finishedSizeMethodSchema = z.enum([
  'planar-faces',
  'planar-face-and-principal-axis',
  'principal-axes',
  'global-axes',
]);

/**
 * The smallest box around the part in its own orientation: the blank (guidelines 7.2, FR-05).
 * Sorted ascending, each size with its direction. None of them is called the length: which one
 * runs with the grain is Crafter's fact, not the model's (roadmap G6).
 */
export const finishedSizeSchema = z.object({
  sizesMm: vectorMm,
  /** Direction of each size. Signs fixed; the third is the cross product of the first two. */
  axes: z.tuple([direction, direction, direction]),
  method: finishedSizeMethodSchema,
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
  /** Null only for a shape with no vertices. */
  finishedSize: finishedSizeSchema.nullable(),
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
  /** The `parts.glb` written beside this file: one node per part that has a solid. */
  mesh: z.object({
    file: z.literal('parts.glb'),
    linearDeflectionMm: z.number().positive(),
    nodeCount: z.number().int(),
  }),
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
export type FinishedSize = z.infer<typeof finishedSizeSchema>;
export type FinishedSizeMethod = z.infer<typeof finishedSizeMethodSchema>;
export type Direction = z.infer<typeof direction>;
