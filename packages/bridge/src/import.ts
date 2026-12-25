/**
 * The `import` job (guidelines 7.2): reads a `.FCStd`, never changing it, and writes
 * `geometry.json` and `parts.glb` into an output folder (in a real library, the design's
 * `derived/` folder).
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { geometrySchema, type Geometry } from './geometry.ts';
import type { BridgeFailure } from './outcome.ts';
import type { JobDiagnostics, JobRunner } from './runner.ts';

export const importScript = 'crafter_import.py';
export const geometryFileName = 'geometry.json';
export const glbFileName = 'parts.glb';
/** Default tessellation for `parts.glb`, as S1 measured it: 0.1 mm linear deflection. */
export const defaultLinearDeflectionMm = 0.1;

/**
 * Default largest angle between neighbouring facets of a curved face: 0.5 rad, FreeCAD's own
 * on-screen default. Without it every circle got about 126 segments, which made a model with
 * round hardware five times heavier and froze the model view (spike S5).
 */
export const defaultAngularDeflectionRad = 0.5;

export interface ImportInput {
  /** Absolute path of the model. Opened, never saved. */
  readonly modelPath: string;
  /** Absolute path of the folder `geometry.json` and `parts.glb` go to; created when missing. */
  readonly outputDir: string;
  /** Tessellation of `parts.glb`. Default {@link defaultLinearDeflectionMm}. */
  readonly linearDeflectionMm?: number;
  /** Tessellation of `parts.glb`. Default {@link defaultAngularDeflectionRad}. */
  readonly angularDeflectionRad?: number;
  readonly timeoutMs?: number;
}

const importValueSchema = z.object({
  geometryFile: z.literal(geometryFileName),
  glbFile: z.literal(glbFileName),
  glb: z.object({
    /** Part nodes, as `geometry.json`'s `mesh.nodeCount`. */
    nodeCount: z.number().int(),
    /** Unlinked-solid nodes (roadmap V1 D24). */
    unlinkedNodeCount: z.number().int(),
    primitiveCount: z.number().int(),
    triangleCount: z.number().int(),
    byteCount: z.number().int(),
    jsonChunkByteCount: z.number().int(),
  }),
  modelSha256: z.string(),
  partCount: z.number().int(),
  unlinkedCount: z.number().int(),
  unsupportedCount: z.number().int(),
  findingCount: z.number().int(),
  timingsMs: z.record(z.string(), z.number()),
});

export type ImportSummary = z.infer<typeof importValueSchema>;

const duplicateSchema = z.object({ crafterId: z.string(), objectNames: z.array(z.string()) });
export type DuplicateId = z.infer<typeof duplicateSchema>;

/** The import job's own failure codes and the details each one carries. */
const importFailureDetails = z.discriminatedUnion('code', [
  z.object({ code: z.literal('model-not-found'), details: z.object({ modelPath: z.string() }) }),
  z.object({ code: z.literal('model-unreadable'), details: z.object({ modelPath: z.string() }) }),
  z.object({
    code: z.literal('duplicate-ids'),
    details: z.object({ duplicates: z.array(duplicateSchema).min(1) }),
  }),
  z.object({ code: z.literal('invalid-input'), details: z.object({ field: z.string() }) }),
  z.object({
    code: z.literal('model-changed'),
    details: z.object({ sha256Before: z.string(), sha256After: z.string() }),
  }),
]);

/** Every way an import can fail: the bridge's own reasons and the job's. A closed set. */
export type ImportFailure =
  | Exclude<BridgeFailure, { readonly reason: 'job-failed' }>
  | { readonly reason: 'model-not-found'; readonly message: string; readonly modelPath: string }
  | { readonly reason: 'model-unreadable'; readonly message: string; readonly modelPath: string }
  | {
      readonly reason: 'duplicate-ids';
      readonly message: string;
      readonly duplicates: readonly DuplicateId[];
    }
  | { readonly reason: 'model-changed'; readonly message: string }
  | { readonly reason: 'invalid-input'; readonly message: string; readonly field: string };

export type ImportOutcome = (
  | {
      readonly ok: true;
      readonly geometry: Geometry;
      readonly geometryPath: string;
      readonly glbPath: string;
      readonly summary: ImportSummary;
    }
  | ({ readonly ok: false } & ImportFailure)
) & { readonly diagnostics: JobDiagnostics };

async function sha256OfFile(file: string): Promise<string | null> {
  try {
    return createHash('sha256')
      .update(await readFile(file))
      .digest('hex');
  } catch {
    return null;
  }
}

/** Map a `job-failed` result to the import's typed failure; an unknown code is a contract bug. */
function importFailure(code: string, details: unknown, message: string): ImportFailure {
  const parsed = importFailureDetails.safeParse({ code, details });
  if (!parsed.success) {
    return {
      reason: 'invalid-result',
      issues: parsed.error.message,
      message: `The import job failed with an unknown code ${code}: ${message}. This is a bug in the bridge.`,
    };
  }
  const failure = parsed.data;
  switch (failure.code) {
    case 'model-not-found':
    case 'model-unreadable':
      return { reason: failure.code, modelPath: failure.details.modelPath, message };
    case 'duplicate-ids':
      return { reason: 'duplicate-ids', duplicates: failure.details.duplicates, message };
    case 'model-changed':
      return { reason: 'model-changed', message };
    case 'invalid-input':
      return { reason: 'invalid-input', field: failure.details.field, message };
  }
}

/** Run `import` on one model and return its parsed `geometry.json`. */
export async function importModel(runner: JobRunner, input: ImportInput): Promise<ImportOutcome> {
  const shaBefore = await sha256OfFile(input.modelPath);
  const outcome = await runner.run({
    script: importScript,
    input: {
      modelPath: input.modelPath,
      outputDir: input.outputDir,
      tessellation: {
        linearDeflectionMm: input.linearDeflectionMm ?? defaultLinearDeflectionMm,
        angularDeflectionRad: input.angularDeflectionRad ?? defaultAngularDeflectionRad,
      },
    },
    valueSchema: importValueSchema,
    ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
  });
  const { diagnostics } = outcome;
  if (!outcome.ok) {
    if (outcome.reason === 'job-failed') {
      return {
        ok: false,
        ...importFailure(outcome.code, outcome.details, outcome.message),
        diagnostics,
      };
    }
    return { ...outcome, diagnostics };
  }
  const geometryPath = path.join(input.outputDir, geometryFileName);
  let json: unknown;
  try {
    json = JSON.parse(await readFile(geometryPath, 'utf8'));
  } catch (error) {
    return {
      ok: false,
      reason: 'invalid-result',
      issues: String(error),
      message: `The import job reported success but ${geometryPath} cannot be read. This is a bug in the bridge.`,
      diagnostics,
    };
  }
  const parsed = geometrySchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid-result',
      issues: parsed.error.message,
      message: `${geometryPath} does not have the expected shape. This is a bug in the bridge.`,
      diagnostics,
    };
  }
  if (shaBefore === null || parsed.data.model.sha256 !== shaBefore) {
    return {
      ok: false,
      reason: 'model-changed',
      message: 'The model file changed while it was being imported. Save it in FreeCAD and import again.',
      diagnostics,
    };
  }
  return {
    ok: true,
    geometry: parsed.data,
    geometryPath,
    glbPath: path.join(input.outputDir, glbFileName),
    summary: outcome.value,
    diagnostics,
  };
}
