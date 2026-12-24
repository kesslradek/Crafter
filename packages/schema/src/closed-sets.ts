// Every closed set in the database has its one home here. The Drizzle `CHECK`
// constraints (tables.ts), the column types and the Zod schemas are all built
// from these arrays, so a value cannot be allowed in one place and refused in
// another. Open lists (materials, trades, layers) are lookup tables instead
// (guidelines section 5.3).
import { z } from 'zod';

/** `revision.status` (guidelines section 6.2). */
export const revisionStatuses = ['draft', 'released', 'superseded'] as const;
export type RevisionStatus = (typeof revisionStatuses)[number];
export const revisionStatusSchema = z.enum(revisionStatuses);

/** `part.kind` (guidelines section 6.2, FR-04, FR-10). */
export const partKinds = ['made', 'bought', 'natural'] as const;
export type PartKind = (typeof partKinds)[number];
export const partKindSchema = z.enum(partKinds);

/**
 * `plan_object.object_type`, and the code prefix of each (guidelines sections 6.1 and 6.3).
 * Only object types that have a code prefix in section 6.3 are listed. "symbol"
 * (section 6.1, FR-37) and `saved_view` (section 6.2) have none yet; adding one is
 * a migration that rebuilds `plan_object` (see the package README).
 */
export const codePrefixByObjectType = {
  part: 'P',
  joint: 'J',
  dimension: 'D',
  step: 'S',
  check: 'C',
  item: 'I',
  placeholder: 'PH',
  note: 'N',
} as const;
export type PlanObjectType = keyof typeof codePrefixByObjectType;
export type CodePrefix = (typeof codePrefixByObjectType)[PlanObjectType];

export const planObjectTypes = Object.keys(codePrefixByObjectType) as [PlanObjectType, ...PlanObjectType[]];
export const planObjectTypeSchema = z.enum(planObjectTypes);

export const codePrefixes = Object.values(codePrefixByObjectType) as [CodePrefix, ...CodePrefix[]];
export const codePrefixSchema = z.enum(codePrefixes);

/**
 * The tables whose rows belong to one revision and are frozen once it leaves
 * `draft` (guidelines section 8, rule 4). Each has the three `<table>_draft_only_*`
 * triggers; the conventions test fails if one is missing or if a table that
 * points at a revision or a plan object is in neither list below.
 */
export const planTables = ['plan_object', 'part', 'parameter', 'part_geometry'] as const;
export type PlanTable = (typeof planTables)[number];

/**
 * Tables that point at a revision or at a plan object but are deliberately not
 * frozen with it, such as build records against a released revision (guidelines
 * section 6.2). None exist yet.
 */
export const unfrozenRevisionTables: readonly string[] = [];

/**
 * Plan object code, for example `P-001`. The number has at least three digits and
 * widens past 999 to `P-1000` with no leading zero. Codes start at 1.
 * Never sort codes as text: use `compareCodes`. The same rule is written in SQL
 * by `codeFormatCheck` in sql-checks.ts; a test runs both on the same samples.
 */
export const planObjectCodePattern = new RegExp(
  `^(${[...codePrefixes].sort((a, b) => b.length - a.length).join('|')})-(?!000$)(\\d{3}|[1-9]\\d{3,})$`,
);
export const planObjectCodeSchema = z.string().regex(planObjectCodePattern);

/**
 * Design code, for example `HX-001` (guidelines section 5.2): two to four capital letters chosen
 * by the owner, a hyphen and three digits, 001 to 999. Unique in a library and never changed; it
 * also starts the name of the design's folder. The same rule is written in SQL by
 * `designCodeCheck` in sql-checks.ts; a test runs both on the same samples.
 */
export const designCodePattern = /^[A-Z]{2,4}-(?!000$)\d{3}$/;
export const designCodeSchema = z.string().regex(designCodePattern);

/** Code of a lookup row (`layer`, `trade`, `material`): lower case, digits and hyphens, starting with a letter. */
export const lookupCodePattern = /^[a-z][a-z0-9-]*$/;
export const lookupCodeSchema = z.string().regex(lookupCodePattern);
