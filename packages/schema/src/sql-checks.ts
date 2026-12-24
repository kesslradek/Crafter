// SQL fragments for CHECK constraints, built from the closed sets so that each
// rule is written once. They are raw SQL on purpose: drizzle-kit copies a CHECK
// into the migration as text, and a bound parameter would not survive that.
import { sql, type SQL } from 'drizzle-orm';
import { codePrefixByObjectType, planObjectTypes } from './closed-sets.ts';

/** Quotes a string as an SQL literal. Only ever used with constants from closed-sets.ts. */
const literal = (value: string): string => `'${value.replaceAll("'", "''")}'`;

/** `column IN ('a', 'b')` for a closed set. */
export const inSet = (column: string, values: readonly string[]): SQL =>
  sql.raw(`${column} IN (${values.map(literal).join(', ')})`);

/** A ULID: 26 characters of Crockford base32, upper case. */
export const ulidCheck = (column: string): SQL =>
  sql.raw(`length(${column}) = 26 AND ${column} NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'`);

/** A UTC timestamp exactly as `Date.prototype.toISOString` writes it: `2026-12-24T15:51:03.123Z`. */
export const utcTimestampCheck = (column: string): SQL =>
  sql.raw(
    `${column} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'`,
  );

/** A SHA-256 as 64 lower-case hexadecimal characters. */
export const sha256Check = (column: string): SQL =>
  sql.raw(`length(${column}) = 64 AND ${column} NOT GLOB '*[^0-9a-f]*'`);

/** A lookup code: see `lookupCodePattern` in closed-sets.ts. */
export const lookupCodeCheck = (column: string): SQL =>
  sql.raw(`${column} GLOB '[a-z]*' AND ${column} NOT GLOB '*[^a-z0-9-]*'`);

/** A design code: see `designCodePattern` in closed-sets.ts. */
export const designCodeCheck = (column: string): SQL =>
  sql.raw(
    `(${['[A-Z][A-Z]', '[A-Z][A-Z][A-Z]', '[A-Z][A-Z][A-Z][A-Z]']
      .map((letters) => `${column} GLOB '${letters}-[0-9][0-9][0-9]'`)
      .join(' OR ')}) AND ${column} NOT GLOB '*-000'`,
  );

/**
 * A design's folder, relative to the library: `designs/` and one folder name made of the
 * design code, optionally a hyphen and a slug of lower-case letters, digits and hyphens.
 */
export const designFolderCheck = (folderColumn: string, codeColumn: string): SQL =>
  sql.raw(
    `(${folderColumn} = 'designs/' || ${codeColumn} OR (${folderColumn} GLOB 'designs/' || ${codeColumn} || '-[a-z0-9]*' AND substr(${folderColumn}, length(${codeColumn}) + 10) NOT GLOB '*[^a-z0-9-]*'))`,
  );

/** A boolean stored as 0 or 1. */
export const booleanCheck = (column: string): SQL => sql.raw(`${column} IN (0, 1)`);

/** The SQL form of `planObjectCodePattern` for one prefix, as a string. */
const codeWithPrefix = (column: string, prefix: string): string => {
  const digits = `substr(${column}, ${prefix.length + 2})`;
  return (
    `(substr(${column}, 1, ${prefix.length + 1}) = '${prefix}-'` +
    ` AND length(${digits}) >= 3` +
    ` AND ${digits} NOT GLOB '*[^0-9]*'` +
    ` AND (length(${digits}) = 3 OR substr(${digits}, 1, 1) <> '0')` +
    ` AND ${digits} <> '000')`
  );
};

/** The code matches the prefix of its object type: `P-001` only on a part. */
export const planObjectCodeCheck = (codeColumn: string, typeColumn: string): SQL =>
  sql.raw(
    `CASE ${typeColumn} ${planObjectTypes
      .map((type) => `WHEN '${type}' THEN ${codeWithPrefix(codeColumn, codePrefixByObjectType[type])}`)
      .join(' ')} ELSE 0 END`,
  );
