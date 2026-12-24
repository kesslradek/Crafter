/**
 * The `stamp` job (guidelines 7.2 and 7.3, roadmap V1.4, decision D7, FR-58, FR-61): sets a
 * permanent `CrafterId` on named objects, or clears it from a named object, and replaces the
 * owner's model with the result only after it has been verified.
 *
 * The safety steps, in order:
 * 1. Read the model once; its SHA-256 must equal the hash from the last import. Its modification
 *    time and size are recorded.
 * 2. Write those bytes to a working copy in a private temporary folder. FreeCAD never opens the
 *    owner's file.
 * 3. The FreeCAD job applies the operations to the copy (all or nothing), recomputes, validates,
 *    saves to a new path in the private folder, reopens it and reads the IDs back.
 * 4. The result is copied into the model's own folder under a hidden temporary name (same volume,
 *    so the final rename is atomic). Immediately before the swap the model's modification time,
 *    size and hash are checked again. The old file is kept in `backup/` beside the model (the
 *    last five are kept), and the new file is renamed into place.
 * 5. Running `import` again is the caller's job.
 *
 * On any failure the model is byte-identical to before and nothing is left beside it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import {
  copyFile,
  link,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { BridgeFailure } from './outcome.ts';
import type { JobDiagnostics, JobRunner } from './runner.ts';

export const stampScript = 'crafter_stamp.py';
/** How many replaced models `backup/` keeps (guidelines 5.2). */
export const defaultBackupsKept = 5;
/** Folder beside the model that holds the replaced files. */
export const backupFolderName = 'backup';
/** Prefix of the temporary file in the model's folder. `.FCBak` is ignored by git and by FreeCAD's open dialog. */
export const stampTempPrefix = '.crafter-stamp-';
export const stampTempSuffix = '.FCBak';

/**
 * A part code (guidelines 6.3): `P-` and at least three digits, never `P-000`; past 999 the
 * number widens with no leading zero. The same pattern as `packages/schema`, repeated here
 * because the bridge does not depend on the database; the job checks it again.
 */
export const partCodePattern = /^P-(?!000$)(\d{3}|[1-9]\d{3,})$/;

const objectName = z.string().min(1);
export const stampOperationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('set'), objectName, crafterId: z.string().regex(partCodePattern) }),
  z.object({ op: z.literal('clear'), objectName }),
]);
export type StampOperation = z.infer<typeof stampOperationSchema>;

/**
 * What to do about the model's interface data (`GuiDocument.xml` and the entries after it:
 * visibility, colours, camera, tree state, thumbnail), which a headless save does not write.
 * - `carry-over` (default): copy those zip entries from the original into the stamped file,
 *   byte for byte, without reading them. The bridge's only write to a `.FCStd` that FreeCAD did
 *   not make itself.
 * - `drop`: keep FreeCAD's headless save as it is. The stamped model opens in FreeCAD without
 *   its colours, camera and thumbnail.
 */
export const interfaceDataModes = ['carry-over', 'drop'] as const;
export type InterfaceDataMode = (typeof interfaceDataModes)[number];
export const defaultInterfaceDataMode: InterfaceDataMode = 'carry-over';

export interface StampInput {
  /** Absolute path of the model. Never opened for writing; replaced by one rename at the end. */
  readonly modelPath: string;
  /** SHA-256 the model had at the last import (`geometry.json` `model.sha256`). */
  readonly expectedSha256: string;
  readonly operations: readonly StampOperation[];
  /** Default {@link defaultInterfaceDataMode}. */
  readonly interfaceData?: InterfaceDataMode;
  /** Default {@link defaultBackupsKept}. */
  readonly backupsKept?: number;
  readonly timeoutMs?: number;
}

/** Seams for tests only. */
export interface StampTestHooks {
  /** Runs after the FreeCAD job and the copy into the model's folder, just before the last check and the swap. */
  readonly beforeSwap?: () => Promise<void> | void;
  /** The clock used to name the backup. */
  readonly now?: () => Date;
}

const appliedSchema = z.object({
  op: z.enum(['set', 'clear']),
  objectName: z.string(),
  crafterId: z.string(),
  changed: z.boolean(),
});
export type AppliedOperation = z.infer<typeof appliedSchema>;

const stampValueSchema = z.object({
  changed: z.boolean(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  applied: z.array(appliedSchema),
  recomputedCount: z.number().int(),
  interfaceData: z
    .object({
      mode: z.enum(interfaceDataModes),
      entriesInModel: z.number().int(),
      entriesCarried: z.number().int(),
    })
    .nullable(),
  partCount: z.number().int(),
  timingsMs: z.record(z.string(), z.number()),
});

const refusalReasons = [
  'object-not-found',
  'already-stamped',
  'code-in-use',
  'no-id',
  'invalid-code',
  'repeated-object',
  'repeated-code',
  'cannot-clear',
] as const;
const refusalSchema = z.object({
  index: z.number().int(),
  op: z.enum(['set', 'clear']),
  objectName: z.string(),
  reason: z.enum(refusalReasons),
  crafterId: z.string().optional(),
  existingCrafterId: z.string().optional(),
  otherObjectNames: z.array(z.string()).optional(),
});
/** Why one operation was refused. */
export type StampRefusal = z.infer<typeof refusalSchema>;

const duplicateSchema = z.object({ crafterId: z.string(), objectNames: z.array(z.string()) });
const partProblemSchema = z.object({
  objectName: z.string(),
  crafterId: z.string(),
  problems: z.array(z.string()),
});

/** The stamp job's own failure codes and the details each one carries. */
const stampFailureDetails = z.discriminatedUnion('code', [
  z.object({ code: z.literal('invalid-input'), details: z.object({ field: z.string() }) }),
  z.object({ code: z.literal('model-not-found'), details: z.object({ modelPath: z.string() }) }),
  z.object({ code: z.literal('model-unreadable'), details: z.object({ modelPath: z.string() }) }),
  z.object({
    code: z.literal('model-changed'),
    details: z.object({ stage: z.literal('in-job'), expectedSha256: z.string(), foundSha256: z.string() }),
  }),
  z.object({ code: z.literal('model-stale'), details: z.object({ objectNames: z.array(z.string()) }) }),
  z.object({
    code: z.literal('operations-refused'),
    details: z.object({ refusals: z.array(refusalSchema).min(1) }),
  }),
  z.object({ code: z.literal('recompute-failed'), details: z.object({ objectNames: z.array(z.string()) }) }),
  z.object({ code: z.literal('geometry-changed'), details: z.object({ objectNames: z.array(z.string()) }) }),
  z.object({
    code: z.literal('invalid-parts'),
    details: z.object({ parts: z.array(partProblemSchema).min(1) }),
  }),
  z.object({
    code: z.literal('duplicate-ids'),
    details: z.object({ duplicates: z.array(duplicateSchema).min(1) }),
  }),
  z.object({
    code: z.literal('interface-data-conflict'),
    details: z.object({ entryNames: z.array(z.string()) }),
  }),
  z.object({ code: z.literal('verification-failed'), details: z.object({ stage: z.string() }) }),
]);

/** Which check found that the model moved. */
export type ModelChangedStage = 'before-copy' | 'in-job' | 'before-swap' | 'after-swap';

/** Every way a stamp can fail: the bridge's own reasons and the job's. A closed set. */
export type StampFailure =
  | Exclude<BridgeFailure, { readonly reason: 'job-failed' }>
  | { readonly reason: 'invalid-input'; readonly message: string; readonly field: string }
  | { readonly reason: 'model-not-found'; readonly message: string; readonly modelPath: string }
  | { readonly reason: 'model-unreadable'; readonly message: string; readonly modelPath: string }
  | {
      readonly reason: 'model-changed';
      readonly message: string;
      readonly stage: ModelChangedStage;
      /** What moved: the bytes, or the modification time or size without the bytes being read. */
      readonly moved: 'hash' | 'mtime-or-size';
    }
  | { readonly reason: 'model-stale'; readonly message: string; readonly objectNames: readonly string[] }
  | {
      readonly reason: 'operations-refused';
      readonly message: string;
      readonly refusals: readonly StampRefusal[];
    }
  | { readonly reason: 'recompute-failed'; readonly message: string; readonly objectNames: readonly string[] }
  | { readonly reason: 'geometry-changed'; readonly message: string; readonly objectNames: readonly string[] }
  | {
      readonly reason: 'invalid-parts';
      readonly message: string;
      readonly parts: readonly z.infer<typeof partProblemSchema>[];
    }
  | {
      readonly reason: 'duplicate-ids';
      readonly message: string;
      readonly duplicates: readonly z.infer<typeof duplicateSchema>[];
    }
  | {
      readonly reason: 'interface-data-conflict';
      readonly message: string;
      readonly entryNames: readonly string[];
    }
  | { readonly reason: 'verification-failed'; readonly message: string; readonly stage: string }
  | { readonly reason: 'swap-failed'; readonly message: string; readonly step: 'copy' | 'backup' | 'rename' };

export interface StampSuccess {
  readonly ok: true;
  /** False when every operation set the code the object already had: nothing was written. */
  readonly changed: boolean;
  readonly sha256Before: string;
  /** SHA-256 of the model now on disk, read back after the swap. Equal to `sha256Before` when nothing changed. */
  readonly sha256: string;
  readonly applied: readonly AppliedOperation[];
  /** Where the replaced file went, or null when nothing changed. */
  readonly backupPath: string | null;
  /** Older backups deleted to keep the last {@link StampInput.backupsKept}. */
  readonly removedBackups: readonly string[];
  /** What was found and carried; null when nothing changed. */
  readonly interfaceData: z.infer<typeof stampValueSchema>['interfaceData'];
  readonly recomputedCount: number;
  readonly partCount: number;
}

export type StampOutcome = (StampSuccess | ({ readonly ok: false } & StampFailure)) & {
  readonly diagnostics: JobDiagnostics | null;
};

const notRun = null;

/** Map a `job-failed` result to the stamp's typed failure; an unknown code is a contract bug. */
function stampFailure(code: string, details: unknown, message: string): StampFailure {
  const parsed = stampFailureDetails.safeParse({ code, details });
  if (!parsed.success) {
    return {
      reason: 'invalid-result',
      issues: parsed.error.message,
      message: `The stamp job failed with an unknown code ${code}: ${message}. This is a bug in the bridge.`,
    };
  }
  const failure = parsed.data;
  switch (failure.code) {
    case 'invalid-input':
      return { reason: 'invalid-input', field: failure.details.field, message };
    case 'model-not-found':
    case 'model-unreadable':
      return { reason: failure.code, modelPath: failure.details.modelPath, message };
    case 'model-changed':
      return { reason: 'model-changed', stage: 'in-job', moved: 'hash', message };
    case 'model-stale':
    case 'recompute-failed':
    case 'geometry-changed':
      return { reason: failure.code, objectNames: failure.details.objectNames, message };
    case 'operations-refused':
      return { reason: 'operations-refused', refusals: failure.details.refusals, message };
    case 'invalid-parts':
      return { reason: 'invalid-parts', parts: failure.details.parts, message };
    case 'duplicate-ids':
      return { reason: 'duplicate-ids', duplicates: failure.details.duplicates, message };
    case 'interface-data-conflict':
      return { reason: 'interface-data-conflict', entryNames: failure.details.entryNames, message };
    case 'verification-failed':
      return { reason: 'verification-failed', stage: failure.details.stage, message };
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

interface FileState {
  readonly mtimeMs: number;
  readonly size: number;
  readonly ino: number;
  /** Permission bits, given to the stamped file too. */
  readonly mode: number;
}

async function fileState(file: string): Promise<FileState | null> {
  try {
    const s = await stat(file);
    return { mtimeMs: s.mtimeMs, size: s.size, ino: s.ino, mode: s.mode & 0o777 };
  } catch {
    return null;
  }
}

const sameState = (a: FileState, b: FileState | null): boolean =>
  b !== null && a.mtimeMs === b.mtimeMs && a.size === b.size && a.ino === b.ino;

async function readOrNull(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

const changedMessage =
  'The model file changed since it was last imported, so nothing was stamped. If FreeCAD has it open, save or close it there, import again, then stamp.';

/** Backup name: `<stem>.<YYYYMMDD-HHMMSS-mmm>[-n].FCStd`, UTC. */
function backupName(stem: string, at: Date, n: number): string {
  const pad = (v: number, width = 2) => String(v).padStart(width, '0');
  const stamp =
    `${String(at.getUTCFullYear())}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}-` +
    `${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}-${pad(at.getUTCMilliseconds(), 3)}`;
  return `${stem}.${stamp}${n > 1 ? `-${String(n)}` : ''}.FCStd`;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Backups of one model in `backup/`, oldest first. Files that do not match the pattern are not touched. */
async function listBackups(backupDir: string, stem: string): Promise<string[]> {
  const pattern = new RegExp(`^${escapeRegExp(stem)}\\.(\\d{8}-\\d{6}-\\d{3})(?:-(\\d+))?\\.FCStd$`);
  const found: { name: string; stamp: string; n: number }[] = [];
  for (const name of await readdir(backupDir)) {
    const match = pattern.exec(name);
    if (match?.[1] !== undefined) found.push({ name, stamp: match[1], n: Number(match[2] ?? '1') });
  }
  found.sort((a, b) => (a.stamp === b.stamp ? a.n - b.n : a.stamp < b.stamp ? -1 : 1));
  return found.map((f) => f.name);
}

/** Keep the old file as a backup: a hard link (the same bytes, no copy), or a copy where links are not supported. */
async function keepBackup(modelPath: string, backupDir: string, stem: string, at: Date): Promise<string> {
  await mkdir(backupDir, { recursive: true });
  for (let n = 1; ; n += 1) {
    const target = path.join(backupDir, backupName(stem, at, n));
    try {
      await link(modelPath, target);
      return target;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') continue;
      if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'EXDEV') throw error;
    }
    try {
      await copyFile(modelPath, target, fsConstants.COPYFILE_EXCL);
      return target;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      throw error;
    }
  }
}

/** Write bytes to a new file with the given permission bits and flush them to disk. */
async function writeDurably(file: string, bytes: Uint8Array, mode: number): Promise<void> {
  const handle = await open(file, 'wx', mode);
  try {
    await handle.chmod(mode);
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Flush a folder's entries (the rename) to disk; best effort, not every file system allows it. */
async function syncFolder(dir: string): Promise<void> {
  try {
    const handle = await open(dir, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch {
    // Not supported here; the rename itself is still atomic.
  }
}

const stampInputSchema = z.object({
  modelPath: z
    .string()
    .refine((p) => path.isAbsolute(p), 'must be absolute')
    .refine((p) => p.toLowerCase().endsWith('.fcstd'), 'must end in .FCStd'),
  expectedSha256: z.string().regex(/^[0-9a-f]{64}$/),
  operations: z.array(stampOperationSchema).min(1),
  interfaceData: z.enum(interfaceDataModes).optional(),
  backupsKept: z.number().int().min(1).optional(),
  timeoutMs: z.number().int().positive().optional(),
});

/** Set or clear `CrafterId` on named objects of a model, under the safety steps above. */
export async function stampModel(
  runner: JobRunner,
  input: StampInput,
  hooks: StampTestHooks = {},
): Promise<StampOutcome> {
  const checked = stampInputSchema.safeParse(input);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    return {
      ok: false,
      reason: 'invalid-input',
      field: issue?.path.join('.') ?? '',
      message: `The stamp request is not valid: ${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}. Nothing was changed.`,
      diagnostics: notRun,
    };
  }
  const { modelPath, expectedSha256, operations } = checked.data;
  const interfaceData = checked.data.interfaceData ?? defaultInterfaceDataMode;
  const backupsKept = checked.data.backupsKept ?? defaultBackupsKept;

  // Step 1: the bytes FreeCAD will work on are exactly the bytes that were imported.
  const stateBefore = await fileState(modelPath);
  const original = await readOrNull(modelPath);
  if (stateBefore === null || original === null) {
    return {
      ok: false,
      reason: 'model-not-found',
      modelPath,
      message: `No model file at ${modelPath}. Nothing was changed.`,
      diagnostics: notRun,
    };
  }
  const sha256Before = sha256(original);
  if (sha256Before !== expectedSha256) {
    return {
      ok: false,
      reason: 'model-changed',
      stage: 'before-copy',
      moved: 'hash',
      message: changedMessage,
      diagnostics: notRun,
    };
  }

  const modelDir = path.dirname(modelPath);
  const baseName = path.basename(modelPath);
  const stem = baseName.slice(0, -'.fcstd'.length);
  const privateDir = await mkdtemp(path.join(tmpdir(), 'crafter-stamp-'));
  const besideModel = path.join(
    modelDir,
    `${stampTempPrefix}${randomBytes(6).toString('hex')}${stampTempSuffix}`,
  );
  try {
    // Step 2: the working copy, under the model's own file name so the document keeps its name.
    const workingPath = path.join(privateDir, 'work', baseName);
    const outputPath = path.join(privateDir, 'out', baseName);
    await mkdir(path.dirname(workingPath));
    await mkdir(path.dirname(outputPath));
    await writeFile(workingPath, original);

    // Step 3: apply, recompute, validate, save to a new path, reopen and read back.
    const outcome = await runner.run({
      script: stampScript,
      input: { workingPath, outputPath, expectedSha256, operations, interfaceData },
      valueSchema: stampValueSchema,
      ...(checked.data.timeoutMs !== undefined ? { timeoutMs: checked.data.timeoutMs } : {}),
    });
    const diagnostics = outcome.diagnostics;
    if (!outcome.ok) {
      if (outcome.reason === 'job-failed') {
        return { ok: false, ...stampFailure(outcome.code, outcome.details, outcome.message), diagnostics };
      }
      return { ...outcome, diagnostics };
    }
    const value = outcome.value;
    const unchanged = {
      ok: true,
      sha256Before,
      applied: value.applied,
      recomputedCount: value.recomputedCount,
      partCount: value.partCount,
      removedBackups: [],
      diagnostics,
    } as const;
    if (!value.changed) {
      return { ...unchanged, changed: false, sha256: sha256Before, backupPath: null, interfaceData: null };
    }
    const stamped = await readOrNull(outputPath);
    if (stamped === null || sha256(stamped) !== value.sha256) {
      return {
        ok: false,
        reason: 'verification-failed',
        stage: 'output-hash',
        message:
          'The stamped file is not the one the job verified. This is a bug in the bridge. Nothing was replaced.',
        diagnostics,
      };
    }

    // Step 4: beside the model, on the same volume, then the last check and one rename.
    try {
      await writeDurably(besideModel, stamped, stateBefore.mode);
      const copied = await readFile(besideModel);
      if (sha256(copied) !== value.sha256) throw new Error('copy differs');
    } catch (error) {
      return {
        ok: false,
        reason: 'swap-failed',
        step: 'copy',
        message: `The stamped file could not be written beside the model (${String(error)}). Nothing was replaced.`,
        diagnostics,
      };
    }
    await hooks.beforeSwap?.();
    const stateNow = await fileState(modelPath);
    if (!sameState(stateBefore, stateNow)) {
      return {
        ok: false,
        reason: 'model-changed',
        stage: 'before-swap',
        moved: 'mtime-or-size',
        message: changedMessage,
        diagnostics,
      };
    }
    const bytesNow = await readOrNull(modelPath);
    if (bytesNow === null || sha256(bytesNow) !== sha256Before) {
      return {
        ok: false,
        reason: 'model-changed',
        stage: 'before-swap',
        moved: 'hash',
        message: changedMessage,
        diagnostics,
      };
    }
    const backupDir = path.join(modelDir, backupFolderName);
    let backupPath: string;
    try {
      backupPath = await keepBackup(modelPath, backupDir, stem, (hooks.now ?? (() => new Date()))());
    } catch (error) {
      return {
        ok: false,
        reason: 'swap-failed',
        step: 'backup',
        message: `The current model could not be kept in ${backupDir} (${String(error)}). Nothing was replaced.`,
        diagnostics,
      };
    }
    try {
      await rename(besideModel, modelPath);
    } catch (error) {
      await rm(backupPath, { force: true });
      return {
        ok: false,
        reason: 'swap-failed',
        step: 'rename',
        message: `The stamped file could not be moved into place (${String(error)}). The model is unchanged.`,
        diagnostics,
      };
    }
    await syncFolder(modelDir);
    const removedBackups: string[] = [];
    const backups = await listBackups(backupDir, stem);
    for (const name of backups.slice(0, Math.max(0, backups.length - backupsKept))) {
      await rm(path.join(backupDir, name), { force: true });
      removedBackups.push(path.join(backupDir, name));
    }
    const after = await readOrNull(modelPath);
    if (after === null || sha256(after) !== value.sha256) {
      return {
        ok: false,
        reason: 'model-changed',
        stage: 'after-swap',
        moved: 'hash',
        message: `The model changed again right after it was stamped. The file it replaced is in ${backupPath}. Import again to see what is there now.`,
        diagnostics,
      };
    }
    return {
      ...unchanged,
      changed: true,
      sha256: value.sha256,
      backupPath,
      removedBackups,
      interfaceData: value.interfaceData,
    };
  } finally {
    await rm(besideModel, { force: true });
    await rm(privateDir, { recursive: true, force: true });
  }
}
