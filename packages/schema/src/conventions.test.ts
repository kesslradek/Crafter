// Guidelines section 5.3, checked against the live schema rather than the
// TypeScript definitions, so hand-written migrations are covered too. Each rule
// is also shown to fail on a deliberately bad table.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { planTables, unfrozenRevisionTables } from './closed-sets.ts';
import type { SqliteConnection } from './database.ts';
import { migrationsTable } from './library.ts';
import { tempLibrary, type TempLibrary } from './test-support.ts';

interface ColumnInfo {
  name: string;
  type: string;
  pk: number;
}
interface ForeignKeyInfo {
  table: string;
  from: string;
}

const snakeCase = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
/** Plural if the last word ends in a single s ("parts"), not "ss" ("glass") or "us" ("status"). */
const looksPlural = (name: string): boolean => /[^su]s$/.test(name.split('_').at(-1) ?? '');
const booleanNameHint =
  /^(can|should|was|does|did|allow|allows|enable|use|uses)_|_flag$|^(enabled|active|deleted|visible|done)$/;
const timeNameHint = /(^|_)(date|time|timestamp|datetime|ts|when)($|_)/;
const timestampGlob = "GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T";

const tableNames = (sqlite: SqliteConnection): string[] =>
  sqlite
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((row) => row.name)
    .filter((name) => name !== migrationsTable);

const tableSql = (sqlite: SqliteConnection, table: string): string =>
  sqlite
    .prepare<[string], { sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table)?.sql ?? '';

const triggerNames = (sqlite: SqliteConnection): Set<string> =>
  new Set(
    sqlite
      .prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all()
      .map((row) => row.name),
  );

/** Every breach of section 5.3 and of the draft-only trigger pattern, one line each. */
const conventionViolations = (sqlite: SqliteConnection): string[] => {
  const problems: string[] = [];
  const triggers = triggerNames(sqlite);
  const plan = new Set<string>(planTables);
  const unfrozen = new Set(unfrozenRevisionTables);

  // A subtype of plan_object, at any depth: its id is a foreign key to plan_object, or to
  // another such subtype (part_geometry's id is its part's id).
  const subtypes = new Set<string>(['plan_object']);
  for (let grew = true; grew;) {
    grew = false;
    for (const table of tableNames(sqlite)) {
      if (subtypes.has(table)) continue;
      const keys = sqlite.pragma(`foreign_key_list("${table}")`) as ForeignKeyInfo[];
      if (keys.some((fk) => fk.from === 'id' && subtypes.has(fk.table))) {
        subtypes.add(table);
        grew = true;
      }
    }
  }

  for (const table of tableNames(sqlite)) {
    const columns = sqlite.pragma(`table_info("${table}")`) as ColumnInfo[];
    const foreignKeys = sqlite.pragma(`foreign_key_list("${table}")`) as ForeignKeyInfo[];
    const ddl = tableSql(sqlite, table);
    const linked = new Set(foreignKeys.map((fk) => fk.from));

    if (!snakeCase.test(table)) problems.push(`${table}: table name is not snake_case`);
    if (looksPlural(table)) problems.push(`${table}: table name is plural`);

    const keys = columns.filter((column) => column.pk > 0);
    const idColumn = keys[0];
    if (keys.length !== 1 || idColumn?.name !== 'id' || idColumn.type.toLowerCase() !== 'text') {
      problems.push(`${table}: primary key is not a single text column named id`);
    }

    for (const column of columns) {
      const where = `${table}.${column.name}`;
      const type = column.type.toLowerCase();
      if (!snakeCase.test(column.name)) problems.push(`${where}: column name is not snake_case`);
      if (column.name.endsWith('_id') && !linked.has(column.name))
        problems.push(`${where}: _id column without a foreign key`);

      const zeroOrOne = new RegExp(`\\b${column.name} IN \\(0, ?1\\)`).test(ddl);
      const booleanLike = type.includes('bool') || zeroOrOne || booleanNameHint.test(column.name);
      const booleanNamed = /^(is|has)_/.test(column.name);
      if (booleanLike && !booleanNamed) problems.push(`${where}: boolean does not start with is_ or has_`);
      if (booleanNamed && !(type === 'integer' && zeroOrOne))
        problems.push(`${where}: is_/has_ column is not a checked 0 or 1`);

      const timestampChecked = ddl.includes(`${column.name} ${timestampGlob}`);
      const timeLike = /date|time/.test(type) || timeNameHint.test(column.name) || timestampChecked;
      if (timeLike && !column.name.endsWith('_at') && !column.name.endsWith('_on')) {
        problems.push(`${where}: time column does not end in _at or _on`);
      }
      if (column.name.endsWith('_at') && !(type === 'text' && timestampChecked)) {
        problems.push(`${where}: _at column is not checked UTC ISO 8601 text`);
      }
      if (
        column.name.endsWith('_on') &&
        !(type === 'text' && ddl.includes(`${column.name} GLOB '[0-9][0-9][0-9][0-9]-`))
      ) {
        problems.push(`${where}: _on column is not checked ISO 8601 date text`);
      }
    }

    const pointsAtRevision =
      columns.some((column) => column.name === 'revision_id') ||
      (table !== 'plan_object' && subtypes.has(table));
    if (pointsAtRevision && !plan.has(table) && !unfrozen.has(table)) {
      problems.push(
        `${table}: belongs to a revision but is in neither planTables nor unfrozenRevisionTables`,
      );
    }
  }

  for (const table of plan) {
    for (const operation of ['insert', 'update', 'delete']) {
      if (!triggers.has(`${table}_draft_only_${operation}`)) {
        problems.push(`${table}: trigger ${table}_draft_only_${operation} is missing`);
      }
    }
  }
  return problems;
};

let temp: TempLibrary;
beforeEach(() => {
  temp = tempLibrary();
});
afterEach(() => {
  temp.dispose();
});

describe('database conventions (guidelines section 5.3)', () => {
  test('the live schema follows them', () => {
    expect(tableNames(temp.library.sqlite)).toEqual([
      'code_counter',
      'design',
      'layer',
      'material',
      'parameter',
      'part',
      'part_geometry',
      'plan_object',
      'revision',
      'trade',
    ]);
    expect(conventionViolations(temp.library.sqlite)).toEqual([]);
  });

  // One throwaway table per rule, so each rule is shown to bite on its own.
  const badTables: [rule: string, ddl: string, expected: string][] = [
    ['plural name', 'CREATE TABLE tools (id text PRIMARY KEY)', 'tools: table name is plural'],
    [
      'camelCase name',
      'CREATE TABLE jointType (id text PRIMARY KEY)',
      'jointType: table name is not snake_case',
    ],
    [
      'integer key',
      'CREATE TABLE tool (id integer PRIMARY KEY)',
      'tool: primary key is not a single text column named id',
    ],
    [
      'key not named id',
      'CREATE TABLE tool (tool_key text PRIMARY KEY)',
      'tool: primary key is not a single text column named id',
    ],
    [
      'unlinked _id',
      'CREATE TABLE tool (id text PRIMARY KEY, supplier_id text)',
      'tool.supplier_id: _id column without a foreign key',
    ],
    [
      'boolean by check',
      'CREATE TABLE tool (id text PRIMARY KEY, sharp integer CHECK (sharp IN (0, 1)))',
      'tool.sharp: boolean does not start with is_ or has_',
    ],
    [
      'boolean by name',
      'CREATE TABLE tool (id text PRIMARY KEY, enabled integer)',
      'tool.enabled: boolean does not start with is_ or has_',
    ],
    [
      'unchecked is_',
      'CREATE TABLE tool (id text PRIMARY KEY, is_sharp text)',
      'tool.is_sharp: is_/has_ column is not a checked 0 or 1',
    ],
    [
      'time by name',
      'CREATE TABLE tool (id text PRIMARY KEY, bought_date text)',
      'tool.bought_date: time column does not end in _at or _on',
    ],
    [
      'time by type',
      'CREATE TABLE tool (id text PRIMARY KEY, bought datetime)',
      'tool.bought: time column does not end in _at or _on',
    ],
    [
      'unchecked _at',
      'CREATE TABLE tool (id text PRIMARY KEY, bought_at integer)',
      'tool.bought_at: _at column is not checked UTC ISO 8601 text',
    ],
    [
      'unchecked _on',
      'CREATE TABLE tool (id text PRIMARY KEY, bought_on text)',
      'tool.bought_on: _on column is not checked ISO 8601 date text',
    ],
    [
      'plan table without triggers',
      'CREATE TABLE joint (id text PRIMARY KEY REFERENCES plan_object (id))',
      'joint: belongs to a revision but is in neither planTables nor unfrozenRevisionTables',
    ],
    [
      'subtype of a subtype without triggers',
      'CREATE TABLE part_finish (id text PRIMARY KEY REFERENCES part (id))',
      'part_finish: belongs to a revision but is in neither planTables nor unfrozenRevisionTables',
    ],
  ];

  test.each(badTables)('a table with a %s is caught', (_rule, ddl, expected) => {
    temp.library.sqlite.exec(ddl);
    expect(conventionViolations(temp.library.sqlite)).toEqual([expected]);
  });

  test('a missing draft-only trigger is caught', () => {
    temp.library.sqlite.exec('DROP TRIGGER part_draft_only_update');
    expect(conventionViolations(temp.library.sqlite)).toEqual([
      'part: trigger part_draft_only_update is missing',
    ]);
  });
});
