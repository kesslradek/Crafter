// Start-up (roadmap V1.1, D4): which library folder, creating and opening it, every refusal as a
// message, the library's settings.json, and the nightly backups.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { libraryPaths, type OpenLibraryFailure } from '@crafter/schema';
import { afterEach, describe, expect, test } from 'vitest';
import { localSettingsFileName, resolveLibraryLocation } from './library-location.ts';
import { nightlyBackupsKept, runNightlyBackup, startNightlyBackups } from './nightly-backup.ts';
import {
  openRefusalMessage,
  readLibrarySettings,
  startLibrary,
  writeLibraryAuthor,
} from './start-library.ts';
import { manualClock, removeTempFolders, tempFolder } from './test-support.ts';

afterEach(removeTempFolders);

describe('which library folder (D4)', () => {
  const repoRoot = '/work/crafter';
  const noFile = () => null;

  test('CRAFTER_LIBRARY comes first', () => {
    expect(
      resolveLibraryLocation({
        env: { CRAFTER_LIBRARY: '/Users/me/Crafter library' },
        repoRoot,
        readLocalFile: () => '{"libraryFolder": "/elsewhere"}',
      }),
    ).toEqual({
      ok: true,
      location: { kind: 'folder', folderPath: '/Users/me/Crafter library', source: 'CRAFTER_LIBRARY' },
    });
  });

  test('then crafter.local.json at the repository root', () => {
    let asked = '';
    const result = resolveLibraryLocation({
      env: {},
      repoRoot,
      readLocalFile: (file) => {
        asked = file;
        return '{"libraryFolder": "/Users/me/lib"}';
      },
    });
    expect(asked).toBe(path.join(repoRoot, localSettingsFileName));
    expect(result).toEqual({
      ok: true,
      location: { kind: 'folder', folderPath: '/Users/me/lib', source: 'crafter.local.json' },
    });
  });

  test('neither set: refused, with a message that says exactly what to set', () => {
    const result = resolveLibraryLocation({ env: {}, repoRoot, readLocalFile: noFile });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('Set CRAFTER_LIBRARY');
    expect(result.message).toContain('{ "libraryFolder": "/absolute/path/to/library" }');
    expect(result.message).toContain(localSettingsFileName);
    expect(result.message).toContain('CRAFTER_TEMP_LIBRARY=1');
  });

  test.each([
    ['a relative path', { CRAFTER_LIBRARY: 'library' }, null, 'must be an absolute path'],
    [
      'a folder inside the repository',
      { CRAFTER_LIBRARY: '/work/crafter/crafter-library' },
      null,
      'which is public',
    ],
    ['the repository itself', {}, '{"libraryFolder": "/work/crafter"}', 'which is public'],
    ['a local file that is not JSON', {}, 'libraryFolder=/x', 'is not valid JSON'],
    ['a local file without the key', {}, '{"folder": "/x"}', 'does not name "libraryFolder"'],
    [
      'both a folder and a temporary library',
      { CRAFTER_LIBRARY: '/x', CRAFTER_TEMP_LIBRARY: '1' },
      null,
      'Set only one',
    ],
  ])('%s is refused', (_what, env, file, expected) => {
    const result = resolveLibraryLocation({ env, repoRoot, readLocalFile: () => file });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(expected);
  });

  test('CRAFTER_TEMP_LIBRARY=1 asks for a throwaway library', () => {
    expect(
      resolveLibraryLocation({ env: { CRAFTER_TEMP_LIBRARY: '1' }, repoRoot, readLocalFile: noFile }),
    ).toEqual({
      ok: true,
      location: { kind: 'temporary' },
    });
  });

  test('the real repository root is found, and a folder under it refused', () => {
    const result = resolveLibraryLocation({
      env: { CRAFTER_LIBRARY: path.join(import.meta.dirname, 'lib') },
    });
    expect(result.ok).toBe(false);
  });
});

describe('opening the library at start', () => {
  test('creates it in a missing folder, then opens it again', async () => {
    const folder = path.join(tempFolder(), 'library');
    const first = await startLibrary(folder);
    expect(first).toMatchObject({ ok: true, created: true, backupPath: null });
    if (first.ok) first.library.close();
    const second = await startLibrary(folder);
    expect(second).toMatchObject({ ok: true, created: false, backupPath: null, migrationsApplied: 0 });
    if (second.ok) second.library.close();
  });

  test('creates it in an empty folder', async () => {
    const result = await startLibrary(tempFolder());
    expect(result).toMatchObject({ ok: true, created: true });
    if (result.ok) result.library.close();
  });

  test('refuses a folder that holds other files', async () => {
    const folder = tempFolder();
    writeFileSync(path.join(folder, 'notes.txt'), 'mine');
    const result = await startLibrary(folder);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('is not empty and holds no crafter.db');
    expect(readdirSync(folder)).toEqual(['notes.txt']);
  });

  test('refuses a tampered and a newer database, without changing them', async () => {
    const folder = path.join(tempFolder(), 'library');
    const created = await startLibrary(folder);
    if (!created.ok) throw new Error(created.message);
    created.library.close();
    const database = libraryPaths(folder).database;

    const raw = new DatabaseSync(database);
    raw.prepare(`UPDATE "__drizzle_migrations" SET hash = 'edited'`).run();
    raw.close();
    const edited = await startLibrary(folder);
    expect(edited.ok).toBe(false);
    if (!edited.ok) expect(edited.message).toContain('A merged migration must never be edited');

    const raw2 = new DatabaseSync(database);
    raw2.prepare(`DELETE FROM "__drizzle_migrations"`).run();
    raw2
      .prepare(`INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES ('future', 99999999999999)`)
      .run();
    raw2.close();
    const newer = await startLibrary(folder);
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.message).toContain('newer Crafter');
  });

  test('every refusal of openLibrary has its own message', () => {
    const reasons: OpenLibraryFailure[] = [
      'not_a_library',
      'wal_unavailable',
      'database_newer_than_app',
      'migration_edited',
      'migration_out_of_order',
      'foreign_key_violation_after_migration',
    ];
    const messages = reasons.map((reason) => openRefusalMessage(reason, '/lib', '/lib/backups/b.db'));
    expect(new Set(messages).size).toBe(reasons.length);
    expect(messages.at(-1)).toContain('/lib/backups/b.db');
  });
});

describe("the library's settings.json", () => {
  test('a library without one has the defaults', () => {
    expect(readLibrarySettings(tempFolder())).toEqual({
      ok: true,
      settings: { freecadCommandPath: null, expectedMajorMinor: null, author: null },
    });
  });

  test('reads the FreeCAD path and version', () => {
    const folder = tempFolder();
    writeFileSync(
      path.join(folder, 'settings.json'),
      JSON.stringify({
        freecad: { commandPath: '/opt/freecadcmd', expectedMajorMinor: '26.3' },
        isLanModeEnabled: false,
        author: 'Radek',
      }),
    );
    expect(readLibrarySettings(folder)).toEqual({
      ok: true,
      settings: { freecadCommandPath: '/opt/freecadcmd', expectedMajorMinor: '26.3', author: 'Radek' },
    });
  });

  test('setting the author keeps every other key; a file that does not parse is left alone (D20)', () => {
    const folder = tempFolder();
    const file = path.join(folder, 'settings.json');
    expect(writeLibraryAuthor(folder, '  Radek ')).toEqual({ ok: true, author: 'Radek' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ author: 'Radek' });
    writeFileSync(file, JSON.stringify({ freecad: { expectedMajorMinor: '26.3' }, isLanModeEnabled: false }));
    expect(writeLibraryAuthor(folder, 'R. K.')).toEqual({ ok: true, author: 'R. K.' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      freecad: { expectedMajorMinor: '26.3' },
      isLanModeEnabled: false,
      author: 'R. K.',
    });
    expect(readdirSync(folder)).toEqual(['settings.json']);
    writeFileSync(file, '{');
    expect(writeLibraryAuthor(folder, 'Radek').ok).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe('{');
  });

  test.each(['{', '{"freecad": {"expectedMajorMinor": "26"}}'])('refuses %j', (text) => {
    const folder = tempFolder();
    writeFileSync(path.join(folder, 'settings.json'), text);
    expect(readLibrarySettings(folder).ok).toBe(false);
  });
});

describe('nightly backups (guidelines section 11)', () => {
  async function library() {
    const result = await startLibrary(path.join(tempFolder(), 'library'));
    if (!result.ok) throw new Error(result.message);
    return result.library;
  }

  test('one copy a day, made with the backup function, readable as a database', async () => {
    const lib = await library();
    const clock = manualClock('2026-12-24T23:59:00.000Z');
    const first = await runNightlyBackup(lib, clock.now());
    expect(first.createdPath).toBe(path.join(lib.folderPath, 'backups', 'crafter-2026-12-24-nightly.db'));
    expect((await runNightlyBackup(lib, clock.now())).createdPath).toBeNull();
    const copy = new DatabaseSync(first.createdPath ?? '', { readOnly: true });
    expect(copy.prepare('SELECT count(*) AS n FROM layer').get()).toEqual({ n: 6 });
    copy.close();
    lib.close();
  });

  test('keeps the newest 14 and never touches the copies taken before a migration', async () => {
    const lib = await library();
    const backups = libraryPaths(lib.folderPath).backups;
    const beforeMigration = path.join(backups, 'crafter-2026-01-01T00-00-00.000Z-before-migration.db');
    writeFileSync(beforeMigration, 'kept');
    const clock = manualClock('2026-12-01T03:00:00.000Z');
    const removed: string[] = [];
    for (let day = 0; day < 20; day += 1) {
      removed.push(...(await runNightlyBackup(lib, clock.now())).removedPaths);
      clock.advanceDays(1);
    }
    const nightly = readdirSync(backups).filter((name) => name.endsWith('-nightly.db'));
    expect(nightly).toHaveLength(nightlyBackupsKept);
    expect(nightly[0]).toBe('crafter-2026-12-07-nightly.db');
    expect(nightly.at(-1)).toBe('crafter-2026-12-20-nightly.db');
    expect(removed.map((file) => path.basename(file))).toEqual(
      ['01', '02', '03', '04', '05', '06'].map((day) => `crafter-2026-12-${day}-nightly.db`),
    );
    expect(existsSync(beforeMigration)).toBe(true);
    lib.close();
  });

  test('the running server makes one on start and checks again on its timer', async () => {
    const lib = await library();
    const clock = manualClock('2026-12-24T10:00:00.000Z');
    const backups = startNightlyBackups({ library: lib, now: clock.now, checkMs: 5 });
    await backups.firstRun;
    clock.advanceDays(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await backups.stop();
    expect(readdirSync(libraryPaths(lib.folderPath).backups).sort()).toEqual([
      'crafter-2026-12-24-nightly.db',
      'crafter-2026-12-25-nightly.db',
    ]);
    lib.close();
  });

  test('a failure is reported, not thrown', async () => {
    const lib = await library();
    mkdirSync(path.join(libraryPaths(lib.folderPath).backups, 'crafter-2026-12-24-nightly.db.partial', 'x'), {
      recursive: true,
    });
    const errors: unknown[] = [];
    // A folder where the partial file must go: rmSync without recursive cannot clear it.
    const backups = startNightlyBackups({
      library: lib,
      now: manualClock('2026-12-24T10:00:00.000Z').now,
      onError: (error) => errors.push(error),
    });
    await backups.firstRun;
    await backups.stop();
    expect(errors).toHaveLength(1);
    lib.close();
  });
});
