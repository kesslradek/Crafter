import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { asc } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, test } from 'vitest';
import { createLibrary, libraryPaths, migrationsFolder, migrationsTable, openLibrary } from './library.ts';
import { fixedLayers } from './seed/layers.ts';
import { seedLibrary } from './seed/seed.ts';
import { layer, material } from './tables.ts';
import { tempFolder, tempLibrary, type TempLibrary } from './test-support.ts';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
const track = (temp: TempLibrary): TempLibrary => {
  cleanups.push(temp.dispose);
  return temp;
};
const folder = () => {
  const temp = tempFolder();
  cleanups.push(temp.remove);
  return temp.path;
};

const countRows = (sqlite: Database.Database, table: string): number =>
  sqlite.prepare<[], { n: number }>(`SELECT count(*) AS n FROM "${table}"`).get()?.n ?? -1;

describe('createLibrary', () => {
  test('creates the folder layout, migrates and seeds', () => {
    const { library, folderPath } = track(tempLibrary());
    const paths = libraryPaths(folderPath);
    expect(existsSync(paths.database)).toBe(true);
    expect(existsSync(paths.backups)).toBe(true);
    expect(existsSync(paths.designs)).toBe(true);
    expect(library.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(library.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(countRows(library.sqlite, 'material')).toBe(18);
    expect(countRows(library.sqlite, migrationsTable)).toBe(readMigrationCount());
    // A new library has nothing to back up.
    expect(readdirSync(paths.backups)).toEqual([]);
  });

  test('the six fixed layers come from the migration and match the constant', () => {
    const { library } = track(tempLibrary());
    const rows = library.db.select().from(layer).orderBy(asc(layer.sortOrder)).all();
    expect(rows).toEqual(fixedLayers.map((row) => ({ ...row })));
  });

  test('seeding again adds nothing', () => {
    const { library } = track(tempLibrary());
    const before = library.db.select().from(material).all();
    seedLibrary(library.db);
    expect(library.db.select().from(material).all()).toEqual(before);
  });

  test('refuses a folder that already holds a library or anything else', () => {
    const { folderPath } = track(tempLibrary());
    expect(createLibrary(folderPath)).toEqual({ ok: false, reason: 'library_exists' });

    const other = folder();
    writeFileSync(join(other, 'notes.txt'), 'hello');
    expect(createLibrary(other)).toEqual({ ok: false, reason: 'folder_not_empty' });
  });

  test('accepts an empty existing folder', () => {
    const empty = folder();
    const created = createLibrary(empty);
    expect(created.ok).toBe(true);
    if (created.ok) created.library.close();
  });
});

describe('openLibrary', () => {
  test('opening an up-to-date library is a no-op', async () => {
    const { library, folderPath } = track(tempLibrary());
    library.close();
    const before = readFileSync(libraryPaths(folderPath).database);

    const opened = await openLibrary(folderPath);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    cleanups.unshift(opened.library.close);
    expect(opened.migrationsApplied).toBe(0);
    expect(opened.backupPath).toBeNull();
    expect(readdirSync(libraryPaths(folderPath).backups)).toEqual([]);
    expect(opened.library.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(opened.library.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(countRows(opened.library.sqlite, 'material')).toBe(18);
    opened.library.close();
    expect(readFileSync(libraryPaths(folderPath).database).equals(before)).toBe(true);
  });

  test('refuses a folder with no database', async () => {
    expect(await openLibrary(folder())).toEqual({ ok: false, reason: 'not_a_library', backupPath: null });
  });

  test('backs the database up into backups/ before running pending migrations', async () => {
    // A library at the first migration only: the layers (migration 0001) are missing.
    const libraryPath = folder();
    const paths = libraryPaths(libraryPath);
    mkdirSync(paths.backups);
    const oldMigrations = join(folder(), 'migrations');
    cpSync(migrationsFolder, oldMigrations, { recursive: true });
    const journalPath = join(oldMigrations, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] };
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
    const old = new Database(paths.database);
    old.pragma('journal_mode = WAL');
    migrate(drizzle({ client: old }), { migrationsFolder: oldMigrations, migrationsTable });
    old.close();

    const opened = await openLibrary(libraryPath, { now: () => new Date('2026-12-24T16:30:00.000Z') });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    cleanups.unshift(opened.library.close);
    expect(opened.migrationsApplied).toBe(readMigrationCount() - 1);
    expect(countRows(opened.library.sqlite, 'layer')).toBe(6);

    expect(opened.backupPath).toBe(
      join(paths.backups, 'crafter-2026-12-24T16-30-00.000Z-before-migration.db'),
    );
    const backup = new Database(opened.backupPath ?? '', { readonly: true, fileMustExist: true });
    expect(countRows(backup, migrationsTable)).toBe(1);
    expect(countRows(backup, 'layer')).toBe(0);
    backup.close();
  });

  test('refuses a database whose recorded migration differs from the file', async () => {
    const { library, folderPath } = track(tempLibrary());
    library.sqlite.prepare(`UPDATE "${migrationsTable}" SET hash = 'edited' WHERE rowid = 1`).run();
    library.close();
    expect(await openLibrary(folderPath)).toEqual({
      ok: false,
      reason: 'migration_edited',
      backupPath: null,
    });
  });

  test('refuses a database migrated by a newer Crafter', async () => {
    const { library, folderPath } = track(tempLibrary());
    library.sqlite
      .prepare(`INSERT INTO "${migrationsTable}" (hash, created_at) VALUES ('future', 99999999999999)`)
      .run();
    library.close();
    expect(await openLibrary(folderPath)).toEqual({
      ok: false,
      reason: 'database_newer_than_app',
      backupPath: null,
    });
  });
});

function readMigrationCount(): number {
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as {
    entries: unknown[];
  };
  return journal.entries.length;
}
