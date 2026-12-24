// The Drizzle handle over one library database, and the refusals the database
// raises on its own (triggers), parsed into data.
import type Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as tables from './tables.ts';

export type CrafterDatabase = BetterSQLite3Database<typeof tables>;
export type SqliteConnection = Database.Database;
/** The database or a transaction on it: what a function that writes rows takes. */
export type CrafterWriter = Pick<CrafterDatabase, 'select' | 'insert' | 'update' | 'delete'>;

/** Sets what every connection needs: WAL and foreign keys (guidelines section 5.3). */
export const configureConnection = (sqlite: SqliteConnection): void => {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
};

export const wrapConnection = (sqlite: SqliteConnection): CrafterDatabase =>
  drizzle({ client: sqlite, schema: tables });

export const databaseRefusalReasons = [
  'revision_not_draft',
  'revision_frozen',
  'object_type_mismatch',
  'immutable',
] as const;
export type DatabaseRefusalReason = (typeof databaseRefusalReasons)[number];
export interface DatabaseRefusal {
  reason: DatabaseRefusalReason;
  table: string;
}

const refusalPattern = /crafter:([a-z_]+):([a-z_]+)/;

/**
 * Reads a refusal raised by a Crafter trigger, as `crafter:<reason>:<table>`.
 * Returns null for any other error, which the caller should treat as a bug.
 */
export const databaseRefusalOf = (error: unknown): DatabaseRefusal | null => {
  if (!(error instanceof Error)) return null;
  const match = refusalPattern.exec(error.message);
  const reason = databaseRefusalReasons.find((candidate) => candidate === match?.[1]);
  const table = match?.[2];
  if (reason === undefined || table === undefined) return null;
  return { reason, table };
};
