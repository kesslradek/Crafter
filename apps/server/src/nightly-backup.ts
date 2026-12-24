/**
 * The nightly copy of `crafter.db` into `backups/` (guidelines section 11), with SQLite's online
 * backup function, 14 kept. One copy per UTC calendar day: the server makes it on start if
 * today's is missing, and checks once an hour while it runs, so a server left running makes one
 * a day and one restarted five times a day still makes one. No scheduling dependency: a timer.
 *
 * Only files named `crafter-YYYY-MM-DD-nightly.db` are counted and rotated. The copies
 * `@crafter/schema` takes before a migration have another name and are never deleted here.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { libraryPaths, type Library } from '@crafter/schema';

/** How many nightly copies are kept (guidelines section 11). */
export const nightlyBackupsKept = 14;

/** How often the running server checks whether today's copy exists. */
export const nightlyBackupCheckMs = 60 * 60 * 1000;

const nightlyName = /^crafter-(\d{4}-\d{2}-\d{2})-nightly\.db$/;

export const nightlyBackupName = (now: Date): string =>
  `crafter-${now.toISOString().slice(0, 10)}-nightly.db`;

export interface NightlyBackupResult {
  /** The copy made, or null when today's already existed. */
  readonly createdPath: string | null;
  /** Nightly copies deleted because more than 14 were kept. */
  readonly removedPaths: readonly string[];
}

/** Makes today's copy unless it exists, then keeps the newest 14. */
export async function runNightlyBackup(library: Library, now: Date): Promise<NightlyBackupResult> {
  const folder = libraryPaths(library.folderPath).backups;
  mkdirSync(folder, { recursive: true });
  const target = path.join(folder, nightlyBackupName(now));
  let createdPath: string | null = null;
  if (!existsSync(target)) {
    // Written under another name and renamed, so a copy cut short is never taken for a good one.
    const partial = `${target}.partial`;
    rmSync(partial, { force: true });
    await library.sqlite.backup(partial);
    renameSync(partial, target);
    createdPath = target;
  }
  const nightly = readdirSync(folder)
    .filter((name) => nightlyName.test(name))
    .sort();
  const removedPaths = nightly.slice(0, Math.max(0, nightly.length - nightlyBackupsKept)).map((name) => {
    const file = path.join(folder, name);
    rmSync(file, { force: true });
    return file;
  });
  return { createdPath, removedPaths };
}

export interface NightlyBackups {
  /** Settles when the copy started on start has finished. */
  readonly firstRun: Promise<void>;
  /** Stops the timer and waits for a copy in progress. */
  stop(): Promise<void>;
}

/** Runs {@link runNightlyBackup} now and then every hour. A failure is reported and retried next hour. */
export function startNightlyBackups(options: {
  readonly library: Library;
  readonly now?: () => Date;
  readonly checkMs?: number;
  readonly onError?: (error: unknown) => void;
}): NightlyBackups {
  const now = options.now ?? (() => new Date());
  const onError =
    options.onError ??
    ((error: unknown) => {
      console.error('The nightly database backup failed; it is tried again in an hour.', error);
    });
  let running: Promise<void> = Promise.resolve();
  const run = (): Promise<void> => {
    running = running.then(() => runNightlyBackup(options.library, now()).then(() => undefined, onError));
    return running;
  };
  const firstRun = run();
  const timer = setInterval(() => void run(), options.checkMs ?? nightlyBackupCheckMs);
  timer.unref();
  return {
    firstRun,
    async stop() {
      clearInterval(timer);
      await running;
    },
  };
}
