/**
 * Runs one bridge job in `freecadcmd` (guidelines 7.2, spike S1).
 *
 * For each job: a new temporary folder holding `job.json`, an empty `FREECAD_USER_HOME`, the
 * result file and the log. `freecadcmd` gets exactly one argument, the entry macro; the job file
 * path goes in `CRAFTER_JOB`; stdin is closed; stdout and stderr go to the log and are never read
 * by code. The process runs in its own process group, which is sent SIGTERM at the timeout and
 * SIGKILL after a grace period. The folder is deleted afterwards. Jobs run one at a time.
 */
import { spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import { interpretRun, type BridgeFailure, type ProcessEnd } from './outcome.ts';
import { jobSchemaVersion, type JobFile } from './result-file.ts';

/** Where FreeCAD 26.3 puts `freecadcmd` on macOS (spike S1). */
export const defaultFreecadcmdPath = '/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd';
/** The FreeCAD version the bridge is tested on (guidelines section 3). */
export const defaultExpectedMajorMinor = '26.3';
export const defaultTimeoutMs = 120_000;
export const defaultKillGraceMs = 5_000;

/** The folder holding the entry macro and the job scripts. */
export const freecadFolder = fileURLToPath(new URL('../freecad/', import.meta.url));
export const entryMacroPath = path.join(freecadFolder, 'crafter_bridge.FCMacro');

/**
 * Which `freecadcmd` to use (guidelines 7.2): `CRAFTER_FREECADCMD`, then the library's
 * `settings.json` value `freecad.commandPath`, then the default macOS path.
 */
export function resolveFreecadcmdPath(
  settingsCommandPath?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const fromEnv = env['CRAFTER_FREECADCMD'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  if (settingsCommandPath !== undefined && settingsCommandPath !== '') return settingsCommandPath;
  return defaultFreecadcmdPath;
}

export interface BridgeOptions {
  /** Absolute path of `freecadcmd`; see {@link resolveFreecadcmdPath}. */
  readonly freecadcmdPath: string;
  /** Refuse any other FreeCAD `major.minor`. Default `"26.3"`. */
  readonly expectedMajorMinor?: string;
  /** Default per-job timeout. */
  readonly defaultTimeoutMs?: number;
  /** Time between SIGTERM and SIGKILL after a timeout. */
  readonly killGraceMs?: number;
  /**
   * Folder that keeps every job's log. Without it a log is kept only when the job fails, beside
   * the deleted job folder in the system temporary folder.
   */
  readonly logDir?: string;
}

export interface JobRequest<T> {
  /** Job script relative to {@link freecadFolder}, for example `crafter_import.py`. */
  readonly script: string;
  /** The job's input, written into the job file as `input`. */
  readonly input: unknown;
  /** Schema of the value the job returns on success. */
  readonly valueSchema: z.ZodType<T>;
  readonly timeoutMs?: number;
}

/** For a person diagnosing a run. Never needed to decide the outcome. */
export interface JobDiagnostics {
  /** Process id, which is also the process group id. Null when the process did not start. */
  readonly pid: number | null;
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly wallMs: number;
  /** The kept log, or null when it was deleted with the job folder. */
  readonly logPath: string | null;
}

export type JobOutcome<T> = (
  | { readonly ok: true; readonly value: T; readonly freecadVersion: readonly string[] }
  | ({ readonly ok: false } & BridgeFailure)
) & { readonly diagnostics: JobDiagnostics };

export interface JobRunner {
  /** Queue a job; resolves when it has run. Never rejects for an expected failure. */
  run<T>(request: JobRequest<T>): Promise<JobOutcome<T>>;
}

/** Environment variables passed through to `freecadcmd`; everything else is left out. */
const passedEnv = ['HOME', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'USER', 'LOGNAME'];

interface SpawnResult extends ProcessEnd {
  readonly pid: number | null;
  readonly spawnError: NodeJS.ErrnoException | null;
}

/** Signal a whole process group; quiet when the group is already gone. */
function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // ESRCH: nothing left in the group.
  }
}

/** True while any process of the group is alive. */
export function processGroupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

function runProcess(
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly env: NodeJS.ProcessEnv;
    readonly logFd: number;
    readonly timeoutMs: number;
    readonly killGraceMs: number;
  },
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      // Own process group, so the timeout can stop FreeCAD and anything it started.
      detached: true,
      stdio: ['ignore', options.logFd, options.logFd],
    });
    const pid = child.pid ?? null;
    let timedOut = false;
    let settled = false;
    let killTimer: NodeJS.Timeout | undefined;
    const termTimer = setTimeout(() => {
      if (pid === null) return;
      timedOut = true;
      signalGroup(pid, 'SIGTERM');
      killTimer = setTimeout(() => {
        signalGroup(pid, 'SIGKILL');
      }, options.killGraceMs);
    }, options.timeoutMs);
    const finish = (result: SpawnResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(termTimer);
      if (killTimer !== undefined) clearTimeout(killTimer);
      // After a timeout, nothing of the group may survive the leader.
      if (timedOut && pid !== null) signalGroup(pid, 'SIGKILL');
      resolve(result);
    };
    child.on('error', (error: NodeJS.ErrnoException) => {
      if (pid === null) {
        finish({ pid, exitCode: null, signal: null, timedOut: false, spawnError: error });
      }
    });
    child.on('close', (exitCode, signal) => {
      finish({ pid, exitCode, signal, timedOut, spawnError: null });
    });
  });
}

function childEnv(jobPath: string, freecadHome: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of passedEnv) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  env['CRAFTER_JOB'] = jobPath;
  env['FREECAD_USER_HOME'] = freecadHome;
  return env;
}

async function isExecutable(file: string): Promise<boolean> {
  try {
    await access(file, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function notFound(file: string): BridgeFailure {
  return {
    reason: 'freecad-not-found',
    path: file,
    message: `freecadcmd was not found or cannot be run at ${file}. Install FreeCAD, or set CRAFTER_FREECADCMD or freecad.commandPath in settings to its path.`,
  };
}

async function runOnce<T>(options: BridgeOptions, request: JobRequest<T>): Promise<JobOutcome<T>> {
  const started = performance.now();
  const timeoutMs = request.timeoutMs ?? options.defaultTimeoutMs ?? defaultTimeoutMs;
  const noRun = {
    pid: null,
    exitCode: null,
    signal: null,
    logPath: null,
  } as const;
  if (!(await isExecutable(options.freecadcmdPath))) {
    return {
      ok: false,
      ...notFound(options.freecadcmdPath),
      diagnostics: { ...noRun, wallMs: performance.now() - started },
    };
  }
  const jobDir = await mkdtemp(path.join(tmpdir(), 'crafter-job-'));
  const freecadHome = path.join(jobDir, 'freecad-home');
  const jobPath = path.join(jobDir, 'job.json');
  const resultPath = path.join(jobDir, 'result.json');
  const logPath = path.join(jobDir, 'freecadcmd.log');
  try {
    await mkdir(freecadHome);
    const job: JobFile = {
      jobSchemaVersion,
      script: request.script,
      resultPath,
      expectedMajorMinor: options.expectedMajorMinor ?? defaultExpectedMajorMinor,
      input: request.input,
    };
    await writeFile(jobPath, JSON.stringify(job, null, 1), 'utf8');
    const log = await open(logPath, 'w');
    let spawned: SpawnResult;
    try {
      spawned = await runProcess(options.freecadcmdPath, [entryMacroPath], {
        cwd: jobDir,
        env: childEnv(jobPath, freecadHome),
        logFd: log.fd,
        timeoutMs,
        killGraceMs: options.killGraceMs ?? defaultKillGraceMs,
      });
    } finally {
      await log.close();
    }
    const resultText = spawned.spawnError === null ? await readIfPresent(resultPath) : null;
    const interpreted =
      spawned.spawnError !== null
        ? ({ ok: false, ...notFound(options.freecadcmdPath) } as const)
        : interpretRun({
            end: spawned,
            timeoutMs,
            resultText,
            expectedMajorMinor: options.expectedMajorMinor ?? defaultExpectedMajorMinor,
            valueSchema: request.valueSchema,
          });
    const keptLog = await keepLog(options.logDir, jobDir, logPath, !interpreted.ok);
    return {
      ...interpreted,
      diagnostics: {
        pid: spawned.pid,
        exitCode: spawned.exitCode,
        signal: spawned.signal,
        wallMs: performance.now() - started,
        logPath: keptLog,
      },
    };
  } finally {
    await rm(jobDir, { recursive: true, force: true });
  }
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}

/** Copy the log out of the job folder when it should outlive it; returns where it went. */
async function keepLog(
  logDir: string | undefined,
  jobDir: string,
  logPath: string,
  failed: boolean,
): Promise<string | null> {
  const target =
    logDir !== undefined
      ? path.join(logDir, `${path.basename(jobDir)}.log`)
      : failed
        ? `${jobDir}.log`
        : null;
  if (target === null) return null;
  try {
    if (logDir !== undefined) await mkdir(logDir, { recursive: true });
    await copyFile(logPath, target);
    return target;
  } catch {
    return null;
  }
}

/**
 * A runner with its own queue: one job at a time, in the order they were asked for. A job that
 * fails or times out does not block the next one.
 */
export function createJobRunner(options: BridgeOptions): JobRunner {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(request: JobRequest<T>): Promise<JobOutcome<T>> {
      const next = tail.then(
        () => runOnce(options, request),
        () => runOnce(options, request),
      );
      tail = next.catch(() => undefined);
      return next;
    },
  };
}
