/**
 * Development only (roadmap P0.8): import a committed fixture into the temporary library, once.
 *
 * The fixture is copied into the library as the design's model (guidelines 5.2) and the bridge's
 * `import` job writes `parts.glb` and `geometry.json` into that design's `derived/` folder. The
 * first request starts the job; every request after it, including those that arrive while it
 * runs, gets the same result, so one fixture never has two FreeCAD processes. A failed import is
 * forgotten, so the next request tries again. Nothing under `fixtures/` is ever written.
 */
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ImportInput, ImportOutcome } from '@crafter/bridge';
import type { DevFixtureName, DevPart } from '@crafter/schema/api';

/** The committed fixtures a development route may import, by name. Read, never written. */
export const fixtureModelPaths: Readonly<Record<DevFixtureName, string>> = {
  'hex-pendant': fileURLToPath(
    new URL('../../../fixtures/hex-pendant/hex_pendant_test.FCStd', import.meta.url),
  ),
};

/** What the import needs from the bridge; a test passes a counting stand-in. */
export type ImportModel = (input: ImportInput) => Promise<ImportOutcome>;

export type FixtureImport =
  | { readonly ok: true; readonly parts: readonly DevPart[]; readonly glbPath: string }
  | {
      readonly ok: false;
      readonly bridgeReason: Exclude<ImportOutcome, { ok: true }>['reason'];
      readonly message: string;
    };

export interface FixtureImports {
  /** The fixture's parts and the path of its `parts.glb`, importing it first if needed. */
  get(fixture: DevFixtureName): Promise<FixtureImport>;
  /** Resolves when no import is running. Never rejects. */
  settle(): Promise<void>;
}

/** The design folder of a fixture inside the library: `designs/dev-<fixture>/`. */
export const fixtureDesignFolder = (libraryFolder: string, fixture: DevFixtureName): string =>
  path.join(libraryFolder, 'designs', `dev-${fixture}`);

/** The part list as the viewer page needs it, from `geometry.json`. */
export function partsForViewer(outcome: Extract<ImportOutcome, { ok: true }>): DevPart[] {
  return outcome.geometry.parts.map((part) => ({
    id: part.crafterId,
    label: part.label,
    finishedSizeMm: part.measures?.finishedSize?.sizesMm ?? null,
    layerHint: part.hints.layer,
  }));
}

export function createFixtureImports(options: {
  readonly libraryFolder: string;
  readonly importModel: ImportModel;
  readonly modelPaths?: Readonly<Record<DevFixtureName, string>>;
}): FixtureImports {
  const modelPaths = options.modelPaths ?? fixtureModelPaths;
  const running = new Map<DevFixtureName, Promise<FixtureImport>>();

  const run = async (fixture: DevFixtureName): Promise<FixtureImport> => {
    const design = fixtureDesignFolder(options.libraryFolder, fixture);
    const modelPath = path.join(design, 'model', 'model.FCStd');
    await mkdir(path.dirname(modelPath), { recursive: true });
    await copyFile(modelPaths[fixture], modelPath);
    const outcome = await options.importModel({ modelPath, outputDir: path.join(design, 'derived') });
    if (!outcome.ok) return { ok: false, bridgeReason: outcome.reason, message: outcome.message };
    return { ok: true, parts: partsForViewer(outcome), glbPath: outcome.glbPath };
  };

  return {
    get(fixture) {
      const existing = running.get(fixture);
      if (existing !== undefined) return existing;
      const started = run(fixture);
      running.set(fixture, started);
      // Forget a failure, typed or not, so the next request tries again.
      const forget = () => running.delete(fixture);
      void started.then((result) => {
        if (!result.ok) forget();
      }, forget);
      return started;
    },
    async settle() {
      await Promise.allSettled(running.values());
    },
  };
}
