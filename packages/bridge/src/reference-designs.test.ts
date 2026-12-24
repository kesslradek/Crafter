/**
 * The `import` job against the reference designs: the twist floor lamp, the arc floor lamp, the
 * wave shelf and the square beam pendant. Each was built from a picture the owner supplied, carries
 * part IDs and import hints like the hex pendant, and follows guidelines 7.1, so an import must
 * find parts and nothing to fix.
 *
 * Each model is imported from a temporary copy and compared with the expected-result file beside
 * it, which its generator writes (the fixture's README says which numbers are worked out from the
 * parameters and which are regression pins). `CRAFTER_SKIP_FREECAD=1` skips everything that runs
 * FreeCAD; the hash check at the end always runs.
 */
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { createBridge, readGlbJson } from './index.ts';
import { resolveFreecadcmdPath } from './runner.ts';
import { differences, expectedFor, project } from './testing/expected-result.ts';
import {
  copyFixture,
  referenceDesignSha256,
  sha256OfFile,
  skipFreecad,
  tempDir,
} from './testing/fixtures.ts';

const freecadTimeoutMs = 120_000;
const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath() });

/** The six fixed layers by code and the three kinds, repeated here: the bridge does not depend on the schema. */
const layerCodes = ['base', 'wood', 'electrical', 'stone', 'finish', 'safety'];
const partKinds = ['made', 'bought', 'natural'];

const temporary: string[] = [];
afterAll(async () => {
  await Promise.all(temporary.map((dir) => rm(dir, { recursive: true, force: true })));
});

async function outputDir(): Promise<string> {
  const dir = await tempDir('crafter-bridge-out-');
  temporary.push(dir);
  return path.join(dir, 'derived');
}

describe.skipIf(skipFreecad)('import of the reference designs', { timeout: freecadTimeoutMs }, () => {
  for (const modelPath of Object.keys(referenceDesignSha256)) {
    const name = path.basename(modelPath);
    test(`${name}: parts with IDs and hints, nothing to fix, as its expected-result file says`, async () => {
      const copy = await copyFixture(modelPath);
      temporary.push(path.dirname(copy));
      const out = await outputDir();
      const outcome = await bridge.importModel({ modelPath: copy, outputDir: out });
      const expected = await expectedFor(modelPath);
      expect(expected.fixture).toBe(name);
      expect(differences(project(outcome), expected.body)).toEqual([]);
      if (!outcome.ok) throw new Error(`import failed: ${outcome.reason}: ${outcome.message}`);
      const { geometry } = outcome;

      // Guidelines 7.1: every piece is a part, and the model breaks no convention.
      expect(geometry.parts.length).toBeGreaterThan(0);
      expect(geometry.unlinkedSolids).toEqual([]);
      expect(geometry.unsupportedObjects).toEqual([]);
      expect(geometry.conventionFindings).toEqual([]);
      expect(geometry.staleObjectNames).toEqual([]);
      expect(geometry.parameters.length).toBeGreaterThan(0);
      expect(geometry.parameters.filter((p) => p.comment === null || p.value === null)).toEqual([]);

      // Codes P-001 onwards without a gap; each part one measured solid with all four hints.
      expect(geometry.parts.map((p) => p.crafterId)).toEqual(
        geometry.parts.map((_, i) => `P-${String(i + 1).padStart(3, '0')}`),
      );
      for (const part of geometry.parts) {
        expect(part.problems, part.crafterId).toEqual([]);
        expect(part.measures?.solidCount, part.crafterId).toBe(1);
        expect(layerCodes, part.crafterId).toContain(part.hints.layer);
        expect(partKinds, part.crafterId).toContain(part.hints.kind);
        expect(part.hints.material, part.crafterId).toBeTruthy();
        expect(part.hints.note, part.crafterId).toBeTruthy();
      }

      // parts.glb: one node per part, named by its ID.
      const read = readGlbJson(new Uint8Array(await readFile(path.join(out, 'parts.glb'))));
      if (!read.ok) throw new Error(read.message);
      expect((read.gltf.nodes ?? []).map((n) => n.name)).toEqual(geometry.parts.map((p) => p.crafterId));

      // Two runs on the same file give byte-identical output, and the model is left as it was.
      const again = await outputDir();
      const second = await bridge.importModel({ modelPath: copy, outputDir: again });
      expect(second.ok).toBe(true);
      for (const file of ['geometry.json', 'parts.glb']) {
        const a = await readFile(path.join(out, file));
        const b = await readFile(path.join(again, file));
        expect(a.equals(b), `${name} ${file}`).toBe(true);
      }
      expect(await sha256OfFile(copy)).toBe(referenceDesignSha256[modelPath]);
    });
  }
});

describe('after the reference designs', () => {
  test('every committed reference design is byte-identical', async () => {
    expect(Object.keys(referenceDesignSha256)).toHaveLength(4);
    for (const [file, sha] of Object.entries(referenceDesignSha256)) {
      expect(await sha256OfFile(file), file).toBe(sha);
    }
  });
});
