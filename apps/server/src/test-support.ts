/**
 * Helpers for this workspace's tests. Every library lives in a new folder under the system
 * temporary directory, never in the repository and never in a real library (guidelines 10.7).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Library } from '@crafter/schema';
import { createApp, type AppOptions } from './app.ts';
import { fixtureModelPaths } from './fixture-import.ts';
import { createModelImports, type ImportModel, type ModelImports } from './model-import.ts';
import type { StampModel } from './reconcile-commands.ts';
import { startLibrary } from './start-library.ts';

/** A new, empty temporary folder, removed by `removeTempFolders`. */
const folders: string[] = [];
export function tempFolder(prefix = 'crafter-server-test-'): string {
  const folder = mkdtempSync(path.join(tmpdir(), prefix));
  folders.push(folder);
  return folder;
}
export function removeTempFolders(): void {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
}

/** The hex pendant's bytes, read from the committed fixture, which is never written. */
export const hexPendantBytes = (): Uint8Array =>
  new Uint8Array(readFileSync(fixtureModelPaths['hex-pendant']));

/** A clock that starts at `start` and moves on only when told. */
export function manualClock(start = '2026-12-24T15:00:00.000Z') {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    advanceDays(days: number) {
      current = new Date(current.getTime() + days * 24 * 60 * 60 * 1000);
    },
  };
}

export interface RunningApp {
  readonly app: ReturnType<typeof createApp>;
  readonly library: Library;
  readonly modelImports: ModelImports;
  /** Closes the database, as stopping the server does. The folder stays. */
  close(): void;
}

/** An `importModel` for tests that must not run FreeCAD. */
export const importMustNotRun: ImportModel = () =>
  Promise.reject(new Error('import must not run in this test'));

/** A `stampModel` for tests that must not write a model. */
export const stampMustNotRun: StampModel = () => Promise.reject(new Error('stamp must not run in this test'));

export interface StartAppOptions extends Partial<Omit<AppOptions, 'library' | 'modelImports'>> {
  readonly importModel?: ImportModel;
}

/** Starts the app on a library folder the way `main.ts` does: creating the library on first use. */
export async function startApp(libraryFolder: string, options: StartAppOptions = {}): Promise<RunningApp> {
  const started = await startLibrary(libraryFolder);
  if (!started.ok) throw new Error(started.message);
  const { library } = started;
  const { importModel, ...appOptions } = options;
  const modelImports = createModelImports({
    library,
    importModel: importModel ?? importMustNotRun,
    ...(appOptions.now === undefined ? {} : { now: appOptions.now }),
  });
  const app = createApp({
    freecadMajorMinor: '26.3',
    devFixtures: null,
    stampModel: stampMustNotRun,
    ...appOptions,
    library,
    modelImports,
  });
  return {
    app,
    library,
    modelImports,
    close() {
      if (library.sqlite.open) library.close();
    },
  };
}

/** `POST /api/commands/<name>` with a JSON body. */
export const command = (app: RunningApp['app'], name: string, body: unknown) =>
  app.request(`/api/commands/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** `attachModel`'s multipart upload. */
export function attachRequest(
  app: RunningApp['app'],
  designCode: string,
  bytes: Uint8Array,
  fileName = 'model.FCStd',
) {
  const form = new FormData();
  form.set('designCode', designCode);
  form.set('file', new File([bytes.slice()], fileName));
  return app.request('/api/commands/attachModel', { method: 'POST', body: form });
}
