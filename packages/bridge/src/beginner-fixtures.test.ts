/**
 * The `import` job against the fixtures for what a beginner models (roadmap V1.5): PartDesign
 * bodies, repeats made the ways D2 forbids, a part that is also a tool, models that break the
 * conventions of guidelines 7.1, and the starter model (V1.6).
 *
 * Each fixture is imported from a temporary copy and compared with the expected-result file
 * beside it, which was worked out from the fixture's generator, not copied from an import run.
 * `CRAFTER_SKIP_FREECAD=1` skips everything that runs FreeCAD; the hash checks at the end always run.
 */
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { createBridge, readGlbJson, type Geometry } from './index.ts';
import { resolveFreecadcmdPath } from './runner.ts';
import { differences, expectedFor, project } from './testing/expected-result.ts';
import {
  committedFixtureSha256,
  copyFixture,
  hexPendantPath,
  pinwheelLampPath,
  repoRoot,
  sha256OfFile,
  skipFreecad,
  tempDir,
} from './testing/fixtures.ts';

const freecadTimeoutMs = 60_000;
const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath() });

const fixture = (relative: string): string => path.join(repoRoot, 'fixtures', relative);

/** The new fixture models with their committed SHA-256. The suite ends by checking them. */
const beginnerFixtureSha256: Readonly<Record<string, string>> = {
  [fixture('partdesign-bodies/partdesign_bodies_test.FCStd')]:
    'e1a4b4f96d757bd74d31f19c64783dce2e9c86f796a436449c410fb99804035e',
  [fixture('repeats/repeats_test.FCStd')]: '6feeef7a3dd2af6486caa09564f5fdad6b05541f7a44b1677177ac511e56fde8',
  [fixture('repeats/repeats_copy_test.FCStd')]:
    'f44abda760a63e4621aade0ba332046cd380570f16c9201cf9f13e70ee82ecbb',
  [fixture('part-as-tool/part_as_tool_test.FCStd')]:
    'fa097560e2a8889a5788af343cd5ab4eeac5dfda821f2744f81952fc8fb24f90',
  [fixture('conventions/conventions_test.FCStd')]:
    'fa4fda92f1f794f075db1821fdaaee5723296ef67484deaa0c7c293b80934ab1',
  [fixture('conventions/conventions_no_params_test.FCStd')]:
    '5fc15686c2d3fb0d6fa10ba06b2dca458e2dfaa2934eff4b186ce9b9303acd80',
  [fixture('conventions/conventions_sheet_label_test.FCStd')]:
    'fbb9cf26c128bae36ec30b26f797b25ec3acfda81076fcb4d2cd6fb266d7827b',
  [fixture('starter/starter_lamp.FCStd')]: 'd8e77b900be658b0f9ffc6f54421f7304f21029df24042e63b16dcca1b801b90',
};

const temporary: string[] = [];
afterAll(async () => {
  await Promise.all(temporary.map((dir) => rm(dir, { recursive: true, force: true })));
});

async function copyOf(file: string): Promise<string> {
  const copy = await copyFixture(file);
  temporary.push(path.dirname(copy));
  return copy;
}

async function outputDir(): Promise<string> {
  const dir = await tempDir('crafter-bridge-out-');
  temporary.push(dir);
  return path.join(dir, 'derived');
}

async function importOk(modelPath: string, out?: string): Promise<Geometry> {
  const outcome = await bridge.importModel({ modelPath, outputDir: out ?? (await outputDir()) });
  if (!outcome.ok) throw new Error(`import failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.geometry;
}

describe.skipIf(skipFreecad)('import of the beginner fixtures', { timeout: freecadTimeoutMs }, () => {
  for (const modelPath of Object.keys(beginnerFixtureSha256)) {
    const name = path.basename(modelPath);
    test(`${name}: matches its expected-result file`, async () => {
      const copy = await copyOf(modelPath);
      const out = await outputDir();
      const outcome = await bridge.importModel({ modelPath: copy, outputDir: out });
      const expected = await expectedFor(modelPath);
      expect(expected.fixture).toBe(name);
      expect(differences(project(outcome), expected.body)).toEqual([]);
      if (!outcome.ok) return;
      // Two runs on the same file give byte-identical output.
      const again = await outputDir();
      await importOk(copy, again);
      for (const file of ['geometry.json', 'parts.glb']) {
        const a = await readFile(path.join(out, file));
        const b = await readFile(path.join(again, file));
        expect(a.equals(b), `${name} ${file}`).toBe(true);
      }
      // Import leaves the model byte-identical.
      expect(await sha256OfFile(copy)).toBe(beginnerFixtureSha256[modelPath]);
    });
  }

  describe('PartDesign bodies', () => {
    const modelPath = fixture('partdesign-bodies/partdesign_bodies_test.FCStd');
    let geometry: Geometry;
    let copy: string;
    let out: string;
    beforeAll(async () => {
      copy = await copyOf(modelPath);
      out = await outputDir();
      geometry = await importOk(copy, out);
    }, freecadTimeoutMs);

    test('the CrafterId on the body is the part; parts.glb has one part node for it, and one per unlinked solid', async () => {
      expect(geometry.parts.map((p) => [p.crafterId, p.objectName, p.typeId])).toEqual([
        ['P-001', 'BaseBody', 'PartDesign::Body'],
      ]);
      const read = readGlbJson(new Uint8Array(await readFile(path.join(out, 'parts.glb'))));
      if (!read.ok) throw new Error(read.message);
      expect((read.gltf.nodes ?? []).map((n) => n.name)).toEqual([
        'P-001',
        ...geometry.unlinkedSolids.map((u) => `unlinked:${u.objectName}`),
      ]);
    });

    test('finished size of a body turned by its Placement is measured along the body', () => {
      const arm = geometry.unlinkedSolids.find((u) => u.objectName === 'ArmBody');
      const size = arm?.measures.finishedSize;
      if (size == null) throw new Error('ArmBody has no finished size');
      const [, , long] = size.axes;
      // The long size runs along the arm, turned 30 degrees about Z.
      expect(Math.abs(long[0] * Math.cos(Math.PI / 6) + long[1] * Math.sin(Math.PI / 6))).toBeGreaterThan(
        1 - 1e-9,
      );
    });

    test('moving a body through a parameter changes its placement fingerprint and not its shape', async () => {
      const variantPath = path.join(path.dirname(copy), 'post-moved.FCStd');
      const made = await bridge.runner.run({
        script: 'testing/crafter_test_variant.py',
        input: {
          sourcePath: copy,
          targetPath: variantPath,
          changes: [{ op: 'set-parameter', alias: 'post_x', expression: '80 mm' }],
        },
        valueSchema: z.object({ targetPath: z.string() }),
      });
      if (!made.ok) throw new Error(`variant failed: ${made.reason}: ${made.message}`);
      const moved = await importOk(variantPath);
      const fingerprints = (g: Geometry) =>
        new Map<string, readonly [string | null, string | null]>([
          ...g.parts.map((p) => [p.objectName, [p.shapeFingerprint, p.placementFingerprint]] as const),
          ...g.unlinkedSolids.map((u) => [u.objectName, [u.shapeFingerprint, null]] as const),
        ]);
      const before = fingerprints(geometry);
      const after = fingerprints(moved);
      // The post, the cap attached to its top face and the arm placed on it all keep their shape.
      for (const name of ['PostBody', 'CapBody', 'ArmBody']) {
        expect(after.get(name)?.[0], name).toBe(before.get(name)?.[0]);
      }
      const centre = (g: Geometry, name: string) =>
        g.unlinkedSolids.find((u) => u.objectName === name)?.measures.centreMm?.[0] ?? Number.NaN;
      for (const name of ['PostBody', 'CapBody', 'ArmBody']) {
        expect(centre(moved, name) - centre(geometry, name), name).toBeCloseTo(20, 6);
      }
      // The base's cable hole follows post_x. Its shape fingerprint does not change: a hole moved
      // inside a part keeps volume, area, counts and blank. Only its placement fingerprint does.
      expect(after.get('BaseBody')?.[0]).toBe(before.get('BaseBody')?.[0]);
      expect(after.get('BaseBody')?.[1]).not.toBe(before.get('BaseBody')?.[1]);
    });
  });

  test('hex pendant: nothing unsupported and no convention finding', async () => {
    const geometry = await importOk(await copyOf(hexPendantPath));
    expect(geometry.unsupportedObjects).toEqual([]);
    expect(geometry.conventionFindings).toEqual([]);
  });

  test('pinwheel lamp: nothing unsupported; each parameter without a comment is a warning', async () => {
    const geometry = await importOk(await copyOf(pinwheelLampPath));
    expect(geometry.unsupportedObjects).toEqual([]);
    expect(geometry.conventionFindings).toEqual(
      geometry.parameters.map((p) => ({
        code: 'param-without-comment',
        severity: 'warning',
        alias: p.alias,
        cell: p.cell,
      })),
    );
    expect(geometry.conventionFindings).toHaveLength(7);
  });
});

describe('after the beginner fixtures', () => {
  test('every committed fixture model is byte-identical', async () => {
    const all = { ...committedFixtureSha256, ...beginnerFixtureSha256 };
    expect(Object.keys(all)).toHaveLength(2 + Object.keys(beginnerFixtureSha256).length);
    for (const [file, sha] of Object.entries(all)) {
      expect(await sha256OfFile(file), file).toBe(sha);
    }
  });
});
