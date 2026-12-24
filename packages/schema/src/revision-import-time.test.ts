// Migrations 0005 and 0006 (roadmap V1.7, V1.10): `revision.imported_at`, the time of the last
// import of the revision's model. Its CHECKs accept what they should and refuse what they should,
// a released revision cannot change it, and a library at 0004 is carried forward with it empty.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, test } from 'vitest';
import { databaseRefusalOf } from './database.ts';
import { libraryPaths, migrationsFolder, migrationsTable, openLibrary } from './library.ts';
import { revision } from './tables.ts';
import {
  insertDesign,
  insertRevision,
  setStatus,
  tempFolder,
  tempLibrary,
  timestamp,
  type TempLibrary,
} from './test-support.ts';
import { ulid } from './ulid.ts';

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
const library = (): TempLibrary => {
  const temp = tempLibrary();
  cleanups.push(temp.dispose);
  return temp;
};

describe('revision.imported_at', () => {
  test('a UTC time with a FreeCAD version is kept; another form, or a time without a version, is refused', () => {
    const temp = library();
    const id = insertRevision(temp.library, insertDesign(temp.library));
    const set = (values: Partial<typeof revision.$inferInsert>) => {
      temp.library.db.update(revision).set(values).where(eq(revision.id, id)).run();
    };
    expect(() => {
      set({ importedAt: timestamp });
    }).toThrow(/revision_imported_check/);
    set({ freecadVersion: '26.3.0', importedAt: timestamp });
    expect(temp.library.db.select().from(revision).get()?.importedAt).toBe(timestamp);
    expect(() => {
      set({ importedAt: '2026-12-24 15:00' });
    }).toThrow(/revision_imported_at_check/);
    set({ freecadVersion: null, importedAt: null });
  });

  test('a released revision keeps its import time', () => {
    const temp = library();
    const id = insertRevision(temp.library, insertDesign(temp.library));
    temp.library.db
      .update(revision)
      .set({ freecadVersion: '26.3.0', importedAt: timestamp })
      .where(eq(revision.id, id))
      .run();
    setStatus(temp.library, id, 'released');
    let error: unknown = null;
    try {
      temp.library.db
        .update(revision)
        .set({ importedAt: '2026-12-25T09:00:00.000Z' })
        .where(eq(revision.id, id))
        .run();
    } catch (caught) {
      error = caught;
    }
    expect(databaseRefusalOf(error)).toEqual({ reason: 'revision_frozen', table: 'revision' });
  });
});

describe('migrations 0005 and 0006 on a library at 0004', () => {
  test('carry an imported revision forward with no import time, and keep it frozen once released', async () => {
    const root = tempFolder();
    cleanups.push(root.remove);
    const libraryPath = join(root.path, 'library');
    mkdirSync(libraryPath);
    const paths = libraryPaths(libraryPath);
    mkdirSync(paths.backups);
    const oldMigrations = join(root.path, 'migrations');
    cpSync(migrationsFolder, oldMigrations, { recursive: true });
    const journalPath = join(oldMigrations, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
    const before = journal.entries.findIndex((entry) => entry.tag.startsWith('0005_'));
    expect(before).toBe(5);
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, before) }));
    const old = new Database(paths.database);
    old.pragma('journal_mode = WAL');
    old.pragma('foreign_keys = ON');
    migrate(drizzle({ client: old }), { migrationsFolder: oldMigrations, migrationsTable });
    const designId = ulid();
    old
      .prepare(
        `INSERT INTO design (id, code, name, folder_path, created_at) VALUES (?, 'HX-001', 'Hex pendant', 'designs/HX-001-hex-pendant', ?)`,
      )
      .run(designId, timestamp);
    const revisionId = ulid();
    old
      .prepare(
        `INSERT INTO revision (id, design_id, number, status, model_sha256, freecad_version, created_at) VALUES (?, ?, 1, 'draft', ?, '26.3.0', ?)`,
      )
      .run(revisionId, designId, 'a'.repeat(64), timestamp);
    old.close();

    const opened = await openLibrary(libraryPath);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    cleanups.unshift(opened.library.close);
    const db = opened.library.db;
    expect(db.select().from(revision).get()).toMatchObject({
      id: revisionId,
      freecadVersion: '26.3.0',
      importedAt: null,
    });
    db.update(revision).set({ importedAt: timestamp }).where(eq(revision.id, revisionId)).run();
    db.update(revision)
      .set({ status: 'released', releasedAt: timestamp, snapshotSha256: 'b'.repeat(64) })
      .where(eq(revision.id, revisionId))
      .run();
    expect(() =>
      db.update(revision).set({ importedAt: null }).where(eq(revision.id, revisionId)).run(),
    ).toThrow(/crafter:revision_frozen:revision/);
  });
});
