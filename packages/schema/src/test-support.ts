// Helpers for this package's tests. Every library lives in a fresh folder under
// the system temporary directory, never in the repository or a real library.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { createLibrary, type Library } from './library.ts';
import { fixedLayers } from './seed/layers.ts';
import { design, part, planObject, revision } from './tables.ts';
import { ulid } from './ulid.ts';
import type { RevisionStatus } from './closed-sets.ts';

export const sha = (char: string): string => char.repeat(64);
export const timestamp = '2026-12-24T15:00:00.000Z';

/** A new, empty temporary folder. */
export const tempFolder = (): { path: string; remove: () => void } => {
  const path = mkdtempSync(join(tmpdir(), 'crafter-schema-'));
  return {
    path,
    remove: () => {
      rmSync(path, { recursive: true, force: true });
    },
  };
};

export interface TempLibrary {
  library: Library;
  folderPath: string;
  /** Closes the database and deletes the folder. */
  dispose: () => void;
}

export const tempLibrary = (): TempLibrary => {
  const folder = tempFolder();
  const libraryPath = join(folder.path, 'library');
  const created = createLibrary(libraryPath);
  if (!created.ok) throw new Error(`createLibrary failed: ${created.reason}`);
  return {
    library: created.library,
    folderPath: libraryPath,
    dispose: () => {
      if (created.library.sqlite.open) created.library.close();
      folder.remove();
    },
  };
};

export const woodLayerId = fixedLayers[1].id;

export const insertDesign = (library: Library, code = 'HX-001'): string => {
  const id = ulid();
  library.db
    .insert(design)
    .values({
      id,
      code,
      name: 'Hex pendant',
      folderPath: `designs/${code}-hex-pendant`,
      createdAt: timestamp,
    })
    .run();
  return id;
};

export const insertRevision = (library: Library, designId: string, number = 1): string => {
  const id = ulid();
  library.db
    .insert(revision)
    .values({ id, designId, number, status: 'draft', modelSha256: sha('a'), createdAt: timestamp })
    .run();
  return id;
};

/** Moves a draft revision on to released or superseded, the way the release command will. */
export const setStatus = (library: Library, revisionId: string, status: RevisionStatus): void => {
  const values =
    status === 'released' ? { status, releasedAt: timestamp, snapshotSha256: sha('b') } : { status };
  library.db.update(revision).set(values).where(eq(revision.id, revisionId)).run();
};

export const insertPart = (library: Library, revisionId: string, code: string): string => {
  const id = ulid();
  library.db
    .insert(planObject)
    .values({ id, revisionId, code, objectType: 'part', layerId: woodLayerId })
    .run();
  library.db.insert(part).values({ id, kind: 'made' }).run();
  return id;
};
