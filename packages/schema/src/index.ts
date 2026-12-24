// @crafter/schema: the database of one library. See README.md.
export * from './closed-sets.ts';
export * from './tables.ts';
export {
  configureConnection,
  databaseRefusalOf,
  databaseRefusalReasons,
  type CrafterDatabase,
  type CrafterWriter,
  type DatabaseRefusal,
  type DatabaseRefusalReason,
  type SqliteConnection,
} from './database.ts';
export {
  createLibrary,
  libraryPaths,
  migrationsFolder,
  openLibrary,
  type CreateLibraryResult,
  type Library,
  type LibraryOptions,
  type MigrationProblem,
  type OpenLibraryFailure,
  type OpenLibraryResult,
} from './library.ts';
export {
  allocateCode,
  compareCodes,
  formatCode,
  parseCode,
  recordExistingCode,
  type ParsedCode,
} from './codes.ts';
export { createUlidGenerator, isUlid, ulid, ulidPattern, ulidTimeMs, type UlidSources } from './ulid.ts';
export { fixedLayers, type LayerCode } from './seed/layers.ts';
export { materialSeeds, type MaterialSeed } from './seed/materials.ts';
export { seedLibrary } from './seed/seed.ts';
