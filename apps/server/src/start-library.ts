/**
 * Opening the library at start (roadmap V1.1): create it on first use, otherwise open it through
 * `@crafter/schema`, which backs the database up before migrating and refuses a database it
 * cannot trust. Each refusal becomes one start-up message that says what to do. Also reads the
 * library's own `settings.json` (guidelines 5.2), if it has one.
 */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  createLibrary,
  libraryPaths,
  openLibrary,
  type Library,
  type OpenLibraryFailure,
} from '@crafter/schema';
import { z } from 'zod';

export type StartLibraryResult =
  | {
      readonly ok: true;
      readonly library: Library;
      /** True when this start created the library. */
      readonly created: boolean;
      /** The copy taken before migrating, when migrations ran. */
      readonly backupPath: string | null;
      readonly migrationsApplied: number;
    }
  | { readonly ok: false; readonly message: string };

/** The start-up message for each way `openLibrary` refuses. Exhaustive: a new reason fails to compile. */
export function openRefusalMessage(
  reason: OpenLibraryFailure,
  folderPath: string,
  backupPath: string | null,
): string {
  switch (reason) {
    case 'not_a_library':
      return `${folderPath} holds no crafter.db. Name the folder of an existing library, or an empty or missing folder to create one.`;
    case 'wal_unavailable':
      return `SQLite cannot use its WAL journal in ${folderPath}; this happens on network drives. Move the library to a local disk.`;
    case 'database_newer_than_app':
      return `The library in ${folderPath} was opened by a newer Crafter than this one. Update this checkout (git pull) and start again. Nothing was changed.`;
    case 'migration_edited':
      return `A migration file in this checkout differs from the one the library in ${folderPath} ran. A merged migration must never be edited: restore packages/schema/migrations from git and start again. Nothing was changed.`;
    case 'migration_out_of_order':
      return `The library in ${folderPath} has skipped a migration that this checkout has. This needs a person to look at it; nothing was changed.`;
    case 'foreign_key_violation_after_migration':
      return `Migrating the library in ${folderPath} broke a link between records. Restore the copy taken before migrating${backupPath === null ? '' : `, ${backupPath}`}, over crafter.db, and report this as a bug.`;
  }
}

const ignorableFiles = new Set(['.DS_Store']);

/** Opens the library in `folderPath`, creating it when the folder is missing or empty. */
export async function startLibrary(
  folderPath: string,
  options: { readonly now?: () => Date } = {},
): Promise<StartLibraryResult> {
  const { database } = libraryPaths(folderPath);
  if (!existsSync(database)) {
    const isEmpty =
      !existsSync(folderPath) || readdirSync(folderPath).every((name) => ignorableFiles.has(name));
    if (!isEmpty) {
      return {
        ok: false,
        message: `${folderPath} is not empty and holds no crafter.db, so it is not a library. Name an empty or missing folder to create a library there, or the folder of an existing one.`,
      };
    }
    const created = createLibrary(folderPath);
    if (!created.ok) {
      switch (created.reason) {
        case 'wal_unavailable':
          return { ok: false, message: openRefusalMessage('wal_unavailable', folderPath, null) };
        case 'library_exists':
        case 'folder_not_empty':
          // Checked just above; another process wrote into the folder meanwhile.
          return {
            ok: false,
            message: `${folderPath} changed while the library was being created (${created.reason}). Start again.`,
          };
      }
    }
    return { ok: true, library: created.library, created: true, backupPath: null, migrationsApplied: 0 };
  }
  const opened = await openLibrary(folderPath, options.now === undefined ? {} : { now: options.now });
  if (!opened.ok) {
    return { ok: false, message: openRefusalMessage(opened.reason, folderPath, opened.backupPath) };
  }
  return {
    ok: true,
    library: opened.library,
    created: false,
    backupPath: opened.backupPath,
    migrationsApplied: opened.migrationsApplied,
  };
}

/** What the server reads from the library's `settings.json`. `settings.example.json` shows the shape. */
export interface LibrarySettings {
  /** `freecad.commandPath`, the second choice for `freecadcmd` after `CRAFTER_FREECADCMD`. */
  readonly freecadCommandPath: string | null;
  /** `freecad.expectedMajorMinor`, or null to use the bridge's default. */
  readonly expectedMajorMinor: string | null;
  /** `author`: the one name printed in every title block (D20, FR-01); null until set. */
  readonly author: string | null;
}

/** The author's name as `settings.json` holds it and `setAuthor` accepts it. */
export const authorNameSchema = z.string().trim().min(1).max(200);

const settingsSchema = z.object({
  author: authorNameSchema.optional(),
  freecad: z
    .object({
      commandPath: z.string().min(1).optional(),
      expectedMajorMinor: z
        .string()
        .regex(/^\d+\.\d+$/)
        .optional(),
    })
    .optional(),
});

/** Reads `settings.json`; a library without one has the defaults. A file that does not parse is refused. */
export function readLibrarySettings(
  folderPath: string,
):
  | { readonly ok: true; readonly settings: LibrarySettings }
  | { readonly ok: false; readonly message: string } {
  const file = path.join(folderPath, 'settings.json');
  if (!existsSync(file)) {
    return { ok: true, settings: { freecadCommandPath: null, expectedMajorMinor: null, author: null } };
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { ok: false, message: `${file} is not valid JSON. Fix it, or remove it to use the defaults.` };
  }
  const parsed = settingsSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      message: `${file} does not have the expected shape (${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}). See settings.example.json in the repository.`,
    };
  }
  return {
    ok: true,
    settings: {
      freecadCommandPath: parsed.data.freecad?.commandPath ?? null,
      expectedMajorMinor: parsed.data.freecad?.expectedMajorMinor ?? null,
      author: parsed.data.author ?? null,
    },
  };
}

/**
 * Sets `author` in the library's `settings.json` (D20), creating the file when there is none and
 * keeping every other key as it was. Written to a temporary file in the same folder and renamed over
 * the old one, so a crash leaves the old file or the new one. A file that does not parse, or is not
 * a JSON object, is refused and left alone.
 */
export function writeLibraryAuthor(
  folderPath: string,
  name: string,
): { readonly ok: true; readonly author: string } | { readonly ok: false; readonly message: string } {
  const current = readLibrarySettings(folderPath);
  if (!current.ok) return current;
  const file = path.join(folderPath, 'settings.json');
  const raw: unknown = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, message: `${file} is not a JSON object. Fix it, or remove it to use the defaults.` };
  }
  const author = name.trim();
  const partial = `${file}.${process.pid}.partial`;
  try {
    writeFileSync(partial, `${JSON.stringify({ ...raw, author }, null, 2)}\n`, { flush: true });
    renameSync(partial, file);
  } finally {
    rmSync(partial, { force: true });
  }
  return { ok: true, author };
}
