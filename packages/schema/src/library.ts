// Creating and opening a library folder (guidelines section 5.2): the database
// file, its migrations and the backup taken before any migration (section 10.4).
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import {
  configureConnection,
  wrapConnection,
  type CrafterDatabase,
  type SqliteConnection,
} from './database.ts';
import { seedLibrary } from './seed/seed.ts';

/** The committed migrations, read at run time. */
export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/** Drizzle's own bookkeeping table. Not a Crafter table, so section 5.3 does not apply to it. */
export const migrationsTable = '__drizzle_migrations';

/** The parts of the folder layout the database needs. `settings.json` belongs to the server. */
export const libraryPaths = (folderPath: string) => ({
  database: join(folderPath, 'crafter.db'),
  backups: join(folderPath, 'backups'),
  designs: join(folderPath, 'designs'),
});

export interface Library {
  folderPath: string;
  db: CrafterDatabase;
  /** The raw connection, for pragmas and the backup function. Plan data goes through `db`. */
  sqlite: SqliteConnection;
  close: () => void;
}

export type MigrationProblem =
  /** The database records a migration this code does not have: it was opened by a newer Crafter. */
  | 'database_newer_than_app'
  /** A migration file differs from the one the database ran. A merged migration is never edited. */
  | 'migration_edited'
  /** A migration older than the last applied one has not run. Drizzle 0.45 would skip it for good. */
  | 'migration_out_of_order';

export type OpenLibraryFailure =
  | 'not_a_library'
  | 'wal_unavailable'
  | MigrationProblem
  /** Migrated, but a foreign key no longer holds. Restore the backup named in the result. */
  | 'foreign_key_violation_after_migration';

export type OpenLibraryResult =
  | { ok: true; library: Library; migrationsApplied: number; backupPath: string | null }
  | { ok: false; reason: OpenLibraryFailure; backupPath: string | null };

export type CreateLibraryResult =
  | { ok: true; library: Library }
  | { ok: false; reason: 'library_exists' | 'folder_not_empty' | 'wal_unavailable' };

export interface LibraryOptions {
  /** The clock, for the backup file name. */
  now?: () => Date;
}

interface AppliedRow {
  hash: string;
  createdAt: number | string;
}

/** Compares the migrations on disk with those the database has run. */
const inspectMigrations = (
  sqlite: SqliteConnection,
): { ok: true; pending: number } | { ok: false; reason: MigrationProblem } => {
  const local = readMigrationFiles({ migrationsFolder });
  const hasTable =
    sqlite
      .prepare<[string], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(migrationsTable) !== undefined;
  const applied = hasTable
    ? sqlite
        .prepare<[], AppliedRow>(
          `SELECT hash, created_at AS createdAt FROM "${migrationsTable}" ORDER BY created_at`,
        )
        .all()
    : [];

  for (const row of applied) {
    const match = local.find((migration) => migration.folderMillis === Number(row.createdAt));
    if (match === undefined) return { ok: false, reason: 'database_newer_than_app' };
    if (match.hash !== row.hash) return { ok: false, reason: 'migration_edited' };
  }
  const last = applied.at(-1);
  const lastMs = last === undefined ? -Infinity : Number(last.createdAt);
  const appliedMs = new Set(applied.map((row) => Number(row.createdAt)));
  if (local.some((migration) => migration.folderMillis <= lastMs && !appliedMs.has(migration.folderMillis))) {
    return { ok: false, reason: 'migration_out_of_order' };
  }
  return { ok: true, pending: local.filter((migration) => migration.folderMillis > lastMs).length };
};

/**
 * Runs the pending migrations. Foreign keys are off while they run, as SQLite
 * requires for a table rebuild, and checked afterwards.
 */
const runMigrations = (sqlite: SqliteConnection, db: CrafterDatabase): boolean => {
  sqlite.pragma('foreign_keys = OFF');
  try {
    migrate(db, { migrationsFolder, migrationsTable });
    return (sqlite.pragma('foreign_key_check') as unknown[]).length === 0;
  } finally {
    sqlite.pragma('foreign_keys = ON');
  }
};

/** Copies the database with SQLite's online backup function. */
const backUp = async (sqlite: SqliteConnection, backupsFolder: string, now: Date): Promise<string> => {
  mkdirSync(backupsFolder, { recursive: true });
  const stamp = now.toISOString().replaceAll(':', '-');
  let path = join(backupsFolder, `crafter-${stamp}-before-migration.db`);
  for (let n = 2; existsSync(path); n += 1) {
    path = join(backupsFolder, `crafter-${stamp}-before-migration-${n}.db`);
  }
  await sqlite.backup(path);
  return path;
};

const connect = (databasePath: string, mustExist: boolean): SqliteConnection | null => {
  const sqlite = new Database(databasePath, { fileMustExist: mustExist });
  configureConnection(sqlite);
  if (sqlite.pragma('journal_mode', { simple: true }) !== 'wal') {
    sqlite.close();
    return null;
  }
  return sqlite;
};

const asLibrary = (folderPath: string, sqlite: SqliteConnection, db: CrafterDatabase): Library => ({
  folderPath,
  db,
  sqlite,
  close: () => {
    sqlite.close();
  },
});

/** Files a fresh folder may already hold. */
const ignorableFiles = new Set(['.DS_Store']);

/**
 * Creates a library in an empty or missing folder: the folder layout, the
 * database, every migration and the seed data.
 */
export const createLibrary = (folderPath: string): CreateLibraryResult => {
  const paths = libraryPaths(folderPath);
  if (existsSync(paths.database)) return { ok: false, reason: 'library_exists' };
  if (existsSync(folderPath) && readdirSync(folderPath).some((name) => !ignorableFiles.has(name))) {
    return { ok: false, reason: 'folder_not_empty' };
  }
  mkdirSync(paths.backups, { recursive: true });
  mkdirSync(paths.designs, { recursive: true });

  const sqlite = connect(paths.database, false);
  if (sqlite === null) return { ok: false, reason: 'wal_unavailable' };
  const db = wrapConnection(sqlite);
  if (!runMigrations(sqlite, db)) {
    // A new database holds no rows a foreign key could break: this is a bug in a migration.
    sqlite.close();
    throw new Error('A foreign key fails in a new library: a migration is wrong');
  }
  seedLibrary(db);
  return { ok: true, library: asLibrary(folderPath, sqlite, db) };
};

/**
 * Opens an existing library. If migrations are pending, the database is first
 * copied into `backups/`, then migrated. Opening an up-to-date library changes nothing.
 */
export const openLibrary = async (
  folderPath: string,
  options: LibraryOptions = {},
): Promise<OpenLibraryResult> => {
  const paths = libraryPaths(folderPath);
  if (!existsSync(paths.database)) return { ok: false, reason: 'not_a_library', backupPath: null };

  const sqlite = connect(paths.database, true);
  if (sqlite === null) return { ok: false, reason: 'wal_unavailable', backupPath: null };
  const db = wrapConnection(sqlite);

  const state = inspectMigrations(sqlite);
  if (!state.ok) {
    sqlite.close();
    return { ok: false, reason: state.reason, backupPath: null };
  }
  if (state.pending === 0) {
    return { ok: true, library: asLibrary(folderPath, sqlite, db), migrationsApplied: 0, backupPath: null };
  }

  const now = options.now ?? (() => new Date());
  const backupPath = await backUp(sqlite, paths.backups, now());
  if (!runMigrations(sqlite, db)) {
    sqlite.close();
    return { ok: false, reason: 'foreign_key_violation_after_migration', backupPath };
  }
  return {
    ok: true,
    library: asLibrary(folderPath, sqlite, db),
    migrationsApplied: state.pending,
    backupPath,
  };
};
