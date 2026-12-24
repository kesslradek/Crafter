/**
 * The one backup convention for a model file (guidelines 5.2): a replaced model is kept in
 * `backup/` beside it, named `<model name>.<YYYYMMDD-HHMMSS-mmm>[-n].FCStd` (UTC), and only the
 * last five of the same model are kept. The `stamp` job and the server's `attachModel` both use
 * these functions, so the rule has one home. Pure: no file is read or written here.
 */

/** How many replaced models `backup/` keeps (guidelines 5.2). */
export const defaultBackupsKept = 5;
/** Folder beside the model that holds the replaced files. */
export const backupFolderName = 'backup';

const modelExtension = '.fcstd';

/** The model's file name without its `.FCStd` extension (any case). */
export function modelStem(modelFileName: string): string {
  return modelFileName.toLowerCase().endsWith(modelExtension)
    ? modelFileName.slice(0, -modelExtension.length)
    : modelFileName;
}

/**
 * The name of a backup of `modelFileName` taken at `at`: `<stem>.<YYYYMMDD-HHMMSS-mmm>.FCStd`,
 * UTC. `n` above 1 gives `<stem>.<stamp>-<n>.FCStd`, for a second backup in the same millisecond.
 */
export function modelBackupFileName(modelFileName: string, at: Date, n = 1): string {
  const pad = (v: number, width = 2) => String(v).padStart(width, '0');
  const stamp =
    `${String(at.getUTCFullYear())}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}-` +
    `${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}-${pad(at.getUTCMilliseconds(), 3)}`;
  return `${modelStem(modelFileName)}.${stamp}${n > 1 ? `-${String(n)}` : ''}.FCStd`;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The backups of `modelFileName` among `fileNames`, oldest first. Names that do not match are left out. */
export function modelBackupsOldestFirst(fileNames: readonly string[], modelFileName: string): string[] {
  const pattern = new RegExp(
    `^${escapeRegExp(modelStem(modelFileName))}\\.(\\d{8}-\\d{6}-\\d{3})(?:-(\\d+))?\\.FCStd$`,
  );
  const found: { name: string; stamp: string; n: number }[] = [];
  for (const name of fileNames) {
    const match = pattern.exec(name);
    if (match?.[1] !== undefined) found.push({ name, stamp: match[1], n: Number(match[2] ?? '1') });
  }
  found.sort((a, b) => (a.stamp === b.stamp ? a.n - b.n : a.stamp < b.stamp ? -1 : 1));
  return found.map((f) => f.name);
}

/**
 * Which of `fileNames` (the entries of `backup/`) to delete so that only the newest `kept`
 * backups of `modelFileName` remain. Every other file is never named.
 */
export function modelBackupsToRemove(
  fileNames: readonly string[],
  modelFileName: string,
  kept: number = defaultBackupsKept,
): string[] {
  const backups = modelBackupsOldestFirst(fileNames, modelFileName);
  return backups.slice(0, Math.max(0, backups.length - kept));
}
