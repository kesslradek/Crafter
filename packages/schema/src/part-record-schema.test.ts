// Migration 0004 (roadmap V1.9, D12, D14, D17, D21, D22): the part's record, owner-added
// materials and the design's target moisture content. Each CHECK is shown to accept what it
// should and refuse what it should; the migration is shown to carry a library at 0003 forward.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, test } from 'vitest';
import { libraryPaths, migrationsFolder, migrationsTable, openLibrary } from './library.ts';
import { design, material, part } from './tables.ts';
import {
  insertDesign,
  insertPart,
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

describe('part: grain direction, length source, standing alone', () => {
  test('a unit grain direction is kept; a partial or non-unit one is refused', () => {
    const temp = library();
    const id = insertPart(temp.library, insertRevision(temp.library, insertDesign(temp.library)), 'P-001');
    const set = (x: number | null, y: number | null, z: number | null) =>
      temp.library.db
        .update(part)
        .set({ grainDirectionX: x, grainDirectionY: y, grainDirectionZ: z })
        .where(eq(part.id, id))
        .run();
    set(0, 0.6, 0.8);
    set(null, null, null);
    expect(() => set(1, null, null)).toThrow(/part_grain_direction_check/);
    expect(() => set(1, 1, 0)).toThrow(/part_grain_direction_check/);
    expect(() => set(0, 0, 0)).toThrow(/part_grain_direction_check/);
  });

  test('a length comes from a parameter or is typed, never both, never empty or zero', () => {
    const temp = library();
    const id = insertPart(temp.library, insertRevision(temp.library, insertDesign(temp.library)), 'P-001');
    const set = (lengthParameterName: string | null, typedLengthMm: number | null) =>
      temp.library.db.update(part).set({ lengthParameterName, typedLengthMm }).where(eq(part.id, id)).run();
    set('led_len', null);
    set(null, 2068.1);
    set(null, null);
    expect(() => set('led_len', 2068.1)).toThrow(/part_length_source_check/);
    expect(() => set('', null)).toThrow(/part_length_source_check/);
    expect(() => set(null, 0)).toThrow(/part_length_source_check/);
  });

  test('a rough size is all three sizes or none', () => {
    const temp = library();
    const id = insertPart(temp.library, insertRevision(temp.library, insertDesign(temp.library)), 'P-001');
    temp.library.db
      .update(part)
      .set({ roughThicknessMm: 50, roughWidthMm: 65, roughLengthMm: 500 })
      .where(eq(part.id, id))
      .run();
    expect(() =>
      temp.library.db.update(part).set({ roughWidthMm: null }).where(eq(part.id, id)).run(),
    ).toThrow(/part_rough_size_check/);
  });

  test('a follower has no record of its own: no grain, no length source, not standing alone', () => {
    const temp = library();
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const leader = insertPart(temp.library, revisionId, 'P-002');
    const follower = insertPart(temp.library, revisionId, 'P-003');
    const follow = (values: Partial<typeof part.$inferInsert>) =>
      temp.library.db
        .update(part)
        .set({ kind: null, sameAsPartId: leader, ...values })
        .where(eq(part.id, follower))
        .run();
    expect(() => follow({ grainDirectionX: 1, grainDirectionY: 0, grainDirectionZ: 0 })).toThrow(
      /part_follower_check/,
    );
    expect(() => follow({ lengthParameterName: 'seg_len' })).toThrow(/part_follower_check/);
    expect(() => follow({ isStandingAlone: true })).toThrow(/part_follower_check/);
    follow({});
    expect(temp.library.db.select().from(part).where(eq(part.id, follower)).get()).toMatchObject({
      sameAsPartId: leader,
      kind: null,
      isStandingAlone: false,
    });
  });

  test('the new columns are frozen with a released revision, like the rest of the part', () => {
    const temp = library();
    const revisionId = insertRevision(temp.library, insertDesign(temp.library));
    const id = insertPart(temp.library, revisionId, 'P-001');
    setStatus(temp.library, revisionId, 'released');
    expect(() =>
      temp.library.db.update(part).set({ isStandingAlone: true }).where(eq(part.id, id)).run(),
    ).toThrow(/crafter:revision_not_draft:part/);
  });
});

describe('material: woods and the owner’s own (D12)', () => {
  test('a seeded wood is a wood with its group; an added material is not a wood and has no group', () => {
    const temp = library();
    expect(temp.library.db.select().from(material).where(eq(material.code, 'oak')).get()).toMatchObject({
      isWood: true,
      isCommon: true,
      addedAt: null,
    });
    const add = (values: Partial<typeof material.$inferInsert>) =>
      temp.library.db
        .insert(material)
        .values({
          id: ulid(),
          code: `m-${ulid().toLowerCase()}`,
          name: `Material ${ulid()}`,
          isWood: false,
          typicalUses: [],
          addedAt: timestamp,
          ...values,
        })
        .run();
    add({ densityKgM3: 2700 });
    add({});
    expect(() => add({ isCommon: false })).toThrow(/material_wood_check/);
    expect(() => add({ isWood: true, isCommon: true })).toThrow(/material_wood_check/);
    expect(() => add({ addedAt: '24 December' })).toThrow(/material_added_at_check/);
    expect(() => add({ densityKgM3: 0 })).toThrow(/material_density_check/);
  });
});

describe('design: target moisture content (D5, D21)', () => {
  test('empty until set; 3 to 30 per cent', () => {
    const temp = library();
    const id = insertDesign(temp.library);
    const set = (value: number | null) =>
      temp.library.db.update(design).set({ targetMoistureContentPct: value }).where(eq(design.id, id)).run();
    expect(temp.library.db.select().from(design).get()?.targetMoistureContentPct).toBeNull();
    set(9);
    set(3);
    set(30);
    set(null);
    expect(() => set(2.9)).toThrow(/design_target_moisture_content_check/);
    expect(() => set(31)).toThrow(/design_target_moisture_content_check/);
  });
});

describe('migration 0004 on a library at 0003', () => {
  test('carries parts, followers and materials forward with the new columns empty', async () => {
    const root = tempFolder();
    cleanups.push(root.remove);
    const libraryPath = join(root.path, 'library');
    mkdirSync(libraryPath);
    const paths = libraryPaths(libraryPath);
    mkdirSync(paths.backups);
    // The migrations as they were before 0004.
    const oldMigrations = join(root.path, 'migrations');
    cpSync(migrationsFolder, oldMigrations, { recursive: true });
    const journalPath = join(oldMigrations, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
    const before = journal.entries.findIndex((entry) => entry.tag.startsWith('0004_'));
    expect(before).toBe(4);
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, before) }));
    const old = new Database(paths.database);
    old.pragma('journal_mode = WAL');
    old.pragma('foreign_keys = ON');
    migrate(drizzle({ client: old }), { migrationsFolder: oldMigrations, migrationsTable });
    const materialId = ulid();
    old
      .prepare(
        `INSERT INTO material (id, code, name, is_common, typical_uses) VALUES (?, 'oak', 'Oak, European', 1, '[]')`,
      )
      .run(materialId);
    const designId = ulid();
    old
      .prepare(
        `INSERT INTO design (id, code, name, room_conditions, folder_path, created_at) VALUES (?, 'HX-001', 'Hex pendant', 'Dry, heated', 'designs/HX-001-hex-pendant', ?)`,
      )
      .run(designId, timestamp);
    const revisionId = ulid();
    old
      .prepare(
        `INSERT INTO revision (id, design_id, number, status, created_at) VALUES (?, ?, 1, 'draft', ?)`,
      )
      .run(revisionId, designId, timestamp);
    const layerId = old.prepare<[], { id: string }>(`SELECT id FROM layer WHERE code = 'wood'`).get()?.id;
    const leader = ulid();
    const follower = ulid();
    for (const [id, code] of [
      [leader, 'P-002'],
      [follower, 'P-003'],
    ] as const) {
      old
        .prepare(
          `INSERT INTO plan_object (id, revision_id, code, object_type, layer_id) VALUES (?, ?, ?, 'part', ?)`,
        )
        .run(id, revisionId, code, layerId);
    }
    old
      .prepare(
        `INSERT INTO part (id, kind, material_id, rough_length_mm, rough_width_mm, rough_thickness_mm) VALUES (?, 'made', ?, 500, 65, 50)`,
      )
      .run(leader, materialId);
    old.prepare(`INSERT INTO part (id, same_as_part_id) VALUES (?, ?)`).run(follower, leader);
    old.close();

    const opened = await openLibrary(libraryPath);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    cleanups.unshift(opened.library.close);
    const db = opened.library.db;
    expect(db.select().from(material).get()).toMatchObject({
      id: materialId,
      isWood: true,
      isCommon: true,
      addedAt: null,
    });
    expect(db.select().from(design).get()).toMatchObject({
      roomConditions: 'Dry, heated',
      targetMoistureContentPct: null,
    });
    expect(db.select().from(part).where(eq(part.id, leader)).get()).toEqual({
      id: leader,
      kind: 'made',
      materialId,
      sameAsPartId: null,
      roughLengthMm: 500,
      roughWidthMm: 65,
      roughThicknessMm: 50,
      grainDirectionX: null,
      grainDirectionY: null,
      grainDirectionZ: null,
      lengthParameterName: null,
      typedLengthMm: null,
      isStandingAlone: false,
    });
    expect(db.select().from(part).where(eq(part.id, follower)).get()?.sameAsPartId).toBe(leader);
    // The rebuilt part table has its five triggers again.
    const triggers = opened.library.sqlite
      .prepare<[], { name: string }>(
        `SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'part'`,
      )
      .all()
      .map((row) => row.name)
      .sort();
    expect(triggers).toEqual([
      'part_draft_only_delete',
      'part_draft_only_insert',
      'part_draft_only_update',
      'part_id_immutable',
      'part_object_type_insert',
    ]);
    expect(opened.library.sqlite.pragma('foreign_key_check')).toEqual([]);
  });
});
