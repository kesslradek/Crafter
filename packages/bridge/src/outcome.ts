/**
 * Turning what a `freecadcmd` run left behind into a typed outcome. Pure: no files, no processes,
 * so the whole decision table is unit-tested without FreeCAD.
 *
 * Spike S1: `freecadcmd` exits 0 after an uncaught exception, a syntax error or a missing script.
 * So a run counts as a success only when the result file exists, parses, says `ok`, the exit code
 * is 0 and the FreeCAD version is the expected one. Anything else is a failure, whatever the
 * exit code.
 */
import type { z } from 'zod';
import { resultFileSchema } from './result-file.ts';

/** How the process ended. */
export interface ProcessEnd {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly timedOut: boolean;
}

/** Every way a job can fail that is not a bug in the wrapper. A closed set. */
export type BridgeFailure =
  | { readonly reason: 'freecad-not-found'; readonly message: string; readonly path: string }
  | { readonly reason: 'timeout'; readonly message: string; readonly timeoutMs: number }
  | {
      readonly reason: 'no-result-file';
      readonly message: string;
      readonly exitCode: number | null;
      readonly signal: NodeJS.Signals | null;
    }
  | { readonly reason: 'invalid-result'; readonly message: string; readonly issues: string }
  | {
      readonly reason: 'version-mismatch';
      readonly message: string;
      readonly expected: string;
      readonly found: string;
    }
  | {
      readonly reason: 'job-failed';
      readonly message: string;
      readonly code: string;
      readonly details: Readonly<Record<string, unknown>>;
    }
  | {
      readonly reason: 'script-error';
      readonly message: string;
      readonly errorType: string;
      readonly traceback: string;
    }
  | {
      readonly reason: 'unexpected-exit';
      readonly message: string;
      readonly exitCode: number | null;
      readonly signal: NodeJS.Signals | null;
    };

export type BridgeFailureReason = BridgeFailure['reason'];

export type Interpreted<T> =
  | { readonly ok: true; readonly value: T; readonly freecadVersion: readonly string[] }
  | ({ readonly ok: false } & BridgeFailure);

/** Inputs to {@link interpretRun}. `resultText` is null when there was no result file. */
export interface RunEvidence<T> {
  readonly end: ProcessEnd;
  readonly timeoutMs: number;
  readonly resultText: string | null;
  readonly expectedMajorMinor: string;
  readonly valueSchema: z.ZodType<T>;
}

/** Decide the outcome of one run. The order of the checks is the contract. */
export function interpretRun<T>(evidence: RunEvidence<T>): Interpreted<T> {
  const { end, timeoutMs, resultText, expectedMajorMinor, valueSchema } = evidence;
  if (end.timedOut) {
    return {
      ok: false,
      reason: 'timeout',
      timeoutMs,
      message: `The FreeCAD job did not finish within ${timeoutMs} ms and was stopped. Try again; if it keeps happening, the model may be too large for the time limit.`,
    };
  }
  if (resultText === null) {
    return {
      ok: false,
      reason: 'no-result-file',
      exitCode: end.exitCode,
      signal: end.signal,
      message: `FreeCAD ended (exit code ${String(end.exitCode)}, signal ${String(end.signal)}) without writing a result. See the job log.`,
    };
  }
  let json: unknown;
  try {
    json = JSON.parse(resultText);
  } catch (error) {
    return {
      ok: false,
      reason: 'invalid-result',
      issues: String(error),
      message: 'The result file is not valid JSON. This is a bug in the bridge.',
    };
  }
  const parsed = resultFileSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid-result',
      issues: parsed.error.message,
      message: 'The result file does not have the expected shape. This is a bug in the bridge.',
    };
  }
  const result = parsed.data;
  const found = result.freecad.majorMinor;
  switch (result.outcome) {
    case 'version-mismatch':
      return versionMismatch(result.expected, found);
    case 'job-failed':
      return {
        ok: false,
        reason: 'job-failed',
        code: result.code,
        details: result.details,
        message: result.message,
      };
    case 'script-error':
      return {
        ok: false,
        reason: 'script-error',
        errorType: result.errorType,
        traceback: result.traceback,
        message: `A bridge script failed with ${result.errorType}: ${result.message}. This is a bug in the bridge.`,
      };
    case 'ok':
      break;
  }
  if (end.exitCode !== 0 || end.signal !== null) {
    return {
      ok: false,
      reason: 'unexpected-exit',
      exitCode: end.exitCode,
      signal: end.signal,
      message: `The job reported success but FreeCAD exited with code ${String(end.exitCode)} (signal ${String(end.signal)}). The result is not trusted.`,
    };
  }
  if (found !== expectedMajorMinor) {
    return versionMismatch(expectedMajorMinor, found);
  }
  const value = valueSchema.safeParse(result.value);
  if (!value.success) {
    return {
      ok: false,
      reason: 'invalid-result',
      issues: value.error.message,
      message: 'The job returned a value of the wrong shape. This is a bug in the bridge.',
    };
  }
  return { ok: true, value: value.data, freecadVersion: result.freecad.version };
}

function versionMismatch(expected: string, found: string): Interpreted<never> {
  return {
    ok: false,
    reason: 'version-mismatch',
    expected,
    found,
    message: `FreeCAD ${found} is installed but Crafter is set up for ${expected}. Install FreeCAD ${expected}, or run the bridge tests on ${found} and then change the expected version in settings.`,
  };
}
