// The HTTP API's response shapes: the server builds them, the client parses them with the same
// schemas, so the contract has one home. Zod only; this file loads no database and no Node API,
// so the browser may import it (`@crafter/schema/api`).
import { z } from 'zod';
import { planObjectCodeSchema } from './closed-sets.ts';

/** Why a request failed. A closed set; the HTTP status says the class, this says the cause. */
export const apiFailureReasons = [
  /** A route input did not parse (400). `issues` says which. */
  'invalid-request',
  /** No route at this path, or development routes are off (404). */
  'not-found',
  /** The bridge's `import` job failed (502). `bridgeReason` is the bridge's own reason. */
  'import-failed',
  /** A bug in the server (500). */
  'internal',
] as const;
export type ApiFailureReason = (typeof apiFailureReasons)[number];

export const apiFailureSchema = z.object({
  ok: z.literal(false),
  reason: z.enum(apiFailureReasons),
  /** For a person: what happened and what to do next. */
  message: z.string(),
  issues: z.array(z.string()).optional(),
  bridgeReason: z.string().optional(),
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
