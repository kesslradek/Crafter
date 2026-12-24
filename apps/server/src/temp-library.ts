/**
 * A throwaway library under the system temporary folder, for development and tests. Never a real
 * library (guidelines 10.7). Removed as a whole by `dispose`.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLibrary, type Library } from '@crafter/schema';

export interface TempLibrary {
  readonly library: Library;
  /** The folder holding the library; everything the server wrote is inside it. */
  readonly rootFolder: string;
  /** Closes the database and deletes the folder. Safe to call twice. */
  dispose(): void;
}

export function createTempLibrary(prefix = 'crafter-server-'): TempLibrary {
  const rootFolder = mkdtempSync(path.join(tmpdir(), prefix));
  const created = createLibrary(path.join(rootFolder, 'library'));
  if (!created.ok) {
    rmSync(rootFolder, { recursive: true, force: true });
    // A new folder under the temporary folder cannot hold a library: this is a bug or a broken disk.
    throw new Error(`Cannot create a temporary library: ${created.reason}`);
  }
  let disposed = false;
  return {
    library: created.library,
    rootFolder,
    dispose() {
      if (disposed) return;
      disposed = true;
      created.library.close();
      rmSync(rootFolder, { recursive: true, force: true });
    },
  };
}
