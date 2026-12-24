/**
 * The job file the wrapper writes and the result file the entry macro writes
 * (`freecad/crafter_bridge.FCMacro`). Both are JSON; the result is parsed with Zod before use
 * (guidelines 10.2).
 */
import { z } from 'zod';

export const jobSchemaVersion = 1;
export const resultSchemaVersion = 1;

/** What the wrapper writes into `job.json`, whose path goes to `freecadcmd` in `CRAFTER_JOB`. */
export interface JobFile {
  readonly jobSchemaVersion: typeof jobSchemaVersion;
  /** Job script, relative to `packages/bridge/freecad/`. The entry refuses anything outside it. */
  readonly script: string;
  /** Absolute path the entry writes the result file to. */
  readonly resultPath: string;
  /** The entry refuses to run the job on any other FreeCAD `major.minor`. */
  readonly expectedMajorMinor: string;
  /** The job's own input, defined by each job. */
  readonly input: unknown;
}

const freecadVersion = z.object({
  /** `App.Version()`, eight strings: major, minor, patch, build, … */
  version: z.array(z.string()).min(2),
  majorMinor: z.string(),
});

const header = {
  resultSchemaVersion: z.literal(resultSchemaVersion),
  freecad: freecadVersion,
};

/** The result file, one of four outcomes. */
export const resultFileSchema = z.discriminatedUnion('outcome', [
  z.object({ ...header, outcome: z.literal('ok'), value: z.unknown() }),
  z.object({
    ...header,
    outcome: z.literal('job-failed'),
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()),
  }),
  z.object({ ...header, outcome: z.literal('version-mismatch'), expected: z.string() }),
  z.object({
    ...header,
    outcome: z.literal('script-error'),
    errorType: z.string(),
    message: z.string(),
    traceback: z.string(),
  }),
]);

export type ResultFile = z.infer<typeof resultFileSchema>;
