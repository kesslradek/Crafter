/**
 * Integration tests that run the real `freecadcmd` (guidelines 10.5, bridge integration).
 *
 * All FreeCAD tests live in this one file so that only one `freecadcmd` runs at a time: Vitest
 * runs the tests of a file one after another, and the files of a project in parallel.
 * `CRAFTER_SKIP_FREECAD=1` skips them and says so; otherwise a missing FreeCAD fails them.
 * Every test works on temporary copies; the last tests check that the committed fixtures are
 * unchanged and that no `__pycache__` was left behind.
 */
import { existsSync } from 'node:fs';
import { readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { createBridge, readGlbJson, type Bridge, type Geometry, type Gltf, type Part } from './index.ts';
import { freecadFolder, processGroupAlive, resolveFreecadcmdPath } from './runner.ts';
import {
  committedFixtureSha256,
  copyFixture,
  findPycache,
  hexPendantManifestPath,
  hexPendantPath,
  pinwheelLampPath,
  sha256OfFile,
  skipFreecad,
  tempDir,
} from './testing/fixtures.ts';

const skipNotice =
  '[bridge] CRAFTER_SKIP_FREECAD=1: every test that runs FreeCAD is SKIPPED. Bridge integration is not tested in this run.';

const freecadTimeoutMs = 60_000;
const freecadcmdPath = resolveFreecadcmdPath();
// Job logs go to a folder of this suite's own, removed at the end, never to the system
// temporary folder (where the runner keeps a failed job's log when no logDir is set).
const logDir = await tempDir('crafter-bridge-logs-');
const bridge: Bridge = createBridge({ freecadcmdPath, logDir });

const manifestSchema = z.object({
  parts: z.array(
    z.object({
      id: z.string(),
      object: z.string(),
      label: z.string(),
      layer: z.string(),
      kind: z.string(),
      size_mm: z.tuple([z.number(), z.number(), z.number()]),
      volume_mm3: z.number(),
      faces: z.number(),
    }),
  ),
});

const temporary: string[] = [logDir];
afterAll(async () => {
  await Promise.all(temporary.map((dir) => rm(dir, { recursive: true, force: true })));
});

/** Copy a fixture to a temporary folder that is removed after the suite. */
async function copyOf(fixture: string, name?: string): Promise<string> {
  const copy = await copyFixture(fixture, name);
  temporary.push(path.dirname(copy));
  return copy;
}

async function outputDir(): Promise<string> {
  const dir = await tempDir('crafter-bridge-out-');
  temporary.push(dir);
  return path.join(dir, 'derived');
}

/** Import a model and fail the test with the bridge's message when it does not succeed. */
async function importOk(modelPath: string, out?: string): Promise<Geometry> {
  const outcome = await bridge.importModel({ modelPath, outputDir: out ?? (await outputDir()) });
  if (!outcome.ok) throw new Error(`import failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.geometry;
}

/** Make a variant of a temporary copy with a FreeCAD script, saved under a new name. */
async function variant(source: string, changes: readonly object[]): Promise<string> {
  const targetPath = path.join(path.dirname(source), `variant-${String(temporary.length)}.FCStd`);
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_variant.py',
    input: { sourcePath: source, targetPath, changes },
    valueSchema: z.object({ targetPath: z.string() }),
  });
  if (!outcome.ok) throw new Error(`variant failed: ${outcome.reason}: ${outcome.message}`);
  return outcome.value.targetPath;
}

function byId(geometry: Geometry): Map<string, Part> {
  return new Map(geometry.parts.map((p) => [p.crafterId, p]));
}

const ids = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `P-${String(from + i).padStart(3, '0')}`);

/** The node's `extras.crafter.kind` (roadmap V1 D24): `part` or `unlinked`. */
const kindOf = (node: NonNullable<Gltf['nodes']>[number]): unknown =>
  z.object({ extras: z.object({ crafter: z.object({ kind: z.string() }) }) }).safeParse(node).data?.extras
    .crafter.kind;

async function readGlb(file: string) {
  const read = readGlbJson(new Uint8Array(await readFile(file)));
  if (!read.ok) throw new Error(`${file}: ${read.reason}: ${read.message}`);
  return read;
}

/** POSITION accessor bounds of the mesh of the node with this name. */
function positionBounds(gltf: Gltf, name: string): { min: number[]; max: number[] } {
  const node = gltf.nodes?.find((n) => n.name === name);
  const mesh = node?.mesh === undefined ? undefined : gltf.meshes?.[node.mesh];
  const index = mesh?.primitives[0]?.attributes['POSITION'];
  const accessor = index === undefined ? undefined : gltf.accessors?.[index];
  if (accessor?.min === undefined || accessor.max === undefined) {
    throw new Error(`${name}: no POSITION bounds`);
  }
  return { min: accessor.min, max: accessor.max };
}

/** Signed volume, in m^3, of the closed triangle mesh of one node: positive when it faces out. */
function meshVolume(read: Awaited<ReturnType<typeof readGlb>>, name: string): number {
  const { gltf, bin } = read;
  if (bin === null) throw new Error('no BIN chunk');
  const view = (accessorIndex: number) => {
    const accessor = gltf.accessors?.[accessorIndex];
    const bufferView =
      accessor?.bufferView === undefined ? undefined : gltf.bufferViews?.[accessor.bufferView];
    if (accessor === undefined || bufferView === undefined) throw new Error(`${name}: bad accessor`);
    const start = bin.byteOffset + (bufferView.byteOffset ?? 0);
    return { accessor, data: new DataView(bin.buffer, start, bufferView.byteLength) };
  };
  const node = gltf.nodes?.find((n) => n.name === name);
  const primitive = node?.mesh === undefined ? undefined : gltf.meshes?.[node.mesh]?.primitives[0];
  const positionIndex = primitive?.attributes['POSITION'];
  if (primitive?.indices === undefined || positionIndex === undefined) throw new Error(`${name}: no mesh`);
  const positions = view(positionIndex).data;
  const indices = view(primitive.indices);
  const wide = indices.accessor.componentType === 5125;
  const vertex = (i: number) => [0, 1, 2].map((k) => positions.getFloat32((i * 3 + k) * 4, true));
  let volume = 0;
  for (let t = 0; t < indices.accessor.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      vertex(wide ? indices.data.getUint32((t + k) * 4, true) : indices.data.getUint16((t + k) * 2, true)),
    );
    if (a === undefined || b === undefined || c === undefined) throw new Error('bad triangle');
    const [ax = 0, ay = 0, az = 0] = a;
    const [bx = 0, by = 0, bz = 0] = b;
    const [cx = 0, cy = 0, cz = 0] = c;
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return volume;
}

describe.skipIf(skipFreecad)('FreeCAD bridge', { timeout: freecadTimeoutMs }, () => {
  test('freecadcmd is installed where the bridge looks for it', () => {
    expect(existsSync(freecadcmdPath), `no freecadcmd at ${freecadcmdPath}`).toBe(true);
  });

  describe('import of the hex pendant', () => {
    let geometry: Geometry;
    let modelPath: string;
    let out: string;
    beforeAll(async () => {
      modelPath = await copyOf(hexPendantPath);
      out = await outputDir();
      geometry = await importOk(modelPath, out);
    }, freecadTimeoutMs);

    test('finds 28 parts, P-001 to P-028, and nothing unlinked', () => {
      expect(geometry.parts.map((p) => p.crafterId)).toEqual(ids(1, 28));
      expect(geometry.unlinkedSolids).toEqual([]);
      expect(geometry.helperCount).toBe(55);
      expect(geometry.model.objectCount).toBe(87);
      expect(geometry.staleObjectNames).toEqual([]);
      expect(geometry.parts.every((p) => p.problems.length === 0)).toBe(true);
    });

    test('matches hex_pendant_test.parts.json: objects, labels, hints, volumes, faces, boxes', async () => {
      const manifest = manifestSchema.parse(JSON.parse(await readFile(hexPendantManifestPath, 'utf8')));
      const parts = byId(geometry);
      expect(manifest.parts).toHaveLength(28);
      for (const expected of manifest.parts) {
        const part = parts.get(expected.id);
        expect(part, expected.id).toBeDefined();
        if (part?.measures == null) throw new Error(`${expected.id} has no measures`);
        expect(part.objectName).toBe(expected.object);
        expect(part.label).toBe(expected.label);
        expect(part.hints.layer).toBe(expected.layer);
        expect(part.hints.kind).toBe(expected.kind);
        expect(Math.abs(part.measures.volumeMm3 - expected.volume_mm3)).toBeLessThanOrEqual(1);
        expect(part.measures.faceCount).toBe(expected.faces);
        part.measures.axisAlignedBox.sizeMm.forEach((size, axis) => {
          expect(Math.abs(size - (expected.size_mm[axis] ?? Number.NaN))).toBeLessThanOrEqual(0.1);
        });
      }
    });

    test('reads the Params sheet with values, units and comments', () => {
      const ringAf = geometry.parameters.find((p) => p.alias === 'ring_af');
      expect(ringAf).toEqual({
        alias: 'ring_af',
        cell: 'B2',
        value: 700,
        unit: 'mm',
        comment: 'Ring: outer size across flats',
      });
      expect(geometry.parameters).toHaveLength(36);
      expect(geometry.parameters.find((p) => p.alias === 'k')).toMatchObject({ unit: null });
    });

    test('header: schema version, model hash, FreeCAD version', () => {
      expect(geometry.schemaVersion).toBe(2);
      expect(geometry.model.sha256).toBe(committedFixtureSha256[hexPendantPath]);
      expect(geometry.freecad.majorMinor).toBe('26.3');
    });

    test('congruent segments 2 to 6 share a shape fingerprint; segment 1 (cable hole) does not', () => {
      const parts = byId(geometry);
      const shape = (id: string) => parts.get(id)?.shapeFingerprint;
      const placement = (id: string) => parts.get(id)?.placementFingerprint;
      for (const id of ids(3, 6)) expect(shape(id)).toBe(shape('P-002'));
      expect(shape('P-001')).not.toBe(shape('P-002'));
      expect(new Set(ids(1, 6).map(placement)).size).toBe(6);
    });

    test('S2: all six ring segments report a 45 x 60 x 473.4 mm blank, within 0.1 mm', () => {
      const parts = byId(geometry);
      const segLen = geometry.parameters.find((p) => p.alias === 'seg_len')?.value;
      expect(segLen).toBeCloseTo(473.427, 3);
      ids(1, 6).forEach((id, index) => {
        const size = parts.get(id)?.measures?.finishedSize;
        if (size == null) throw new Error(`${id} has no finished size`);
        const [thickness, width, long] = size.sizesMm;
        expect(Math.abs(thickness - 45), id).toBeLessThanOrEqual(0.1);
        expect(Math.abs(width - 60), id).toBeLessThanOrEqual(0.1);
        expect(Math.abs(long - 473.4), id).toBeLessThanOrEqual(0.1);
        // Stronger than the acceptance: equal to the model's own seg_len to 1 micrometre.
        expect(Math.abs(long - (segLen ?? Number.NaN)), id).toBeLessThanOrEqual(0.001);
        // The 45 mm size is vertical; the long size runs along the segment, which is turned
        // by -60 degrees per segment about Z.
        const [, , vertical] = size.axes[0];
        expect(Math.abs(vertical), id).toBeGreaterThan(1 - 1e-9);
        const turn = (-60 * index * Math.PI) / 180;
        const [x, y, z] = size.axes[2];
        expect(Math.abs(x * Math.cos(turn) + y * Math.sin(turn)), id).toBeGreaterThan(1 - 1e-9);
        expect(Math.abs(z), id).toBeLessThan(1e-9);
      });
    });

    test('two runs on the same file write byte-identical geometry.json and parts.glb', async () => {
      const first = await outputDir();
      const second = await outputDir();
      await importOk(modelPath, first);
      await importOk(modelPath, second);
      for (const file of ['geometry.json', 'parts.glb']) {
        const a = await readFile(path.join(first, file));
        const b = await readFile(path.join(second, file));
        expect(a.equals(b), file).toBe(true);
      }
    });

    test('parts.glb: exactly 28 part nodes named P-001 to P-028, each with one mesh; no unlinked node', async () => {
      const read = await readGlb(path.join(out, 'parts.glb'));
      const nodes = read.gltf.nodes ?? [];
      expect(nodes.filter((n) => kindOf(n) === 'part').map((n) => n.name)).toEqual(ids(1, 28));
      expect(nodes.filter((n) => kindOf(n) !== 'part')).toEqual([]);
      for (const node of nodes)
        expect(node['extras'], node.name).toEqual({ crafter: { kind: 'part', crafterId: node.name } });
      expect(read.gltf.scenes?.[0]?.nodes).toEqual(nodes.map((_, i) => i));
      for (const node of nodes) {
        const mesh = node.mesh === undefined ? undefined : read.gltf.meshes?.[node.mesh];
        expect(mesh?.primitives, node.name).toHaveLength(1);
        const position = mesh?.primitives[0]?.attributes['POSITION'];
        const count = position === undefined ? 0 : (read.gltf.accessors?.[position]?.count ?? 0);
        expect(count, node.name).toBeGreaterThan(0);
      }
      expect(geometry.mesh).toEqual({
        file: 'parts.glb',
        linearDeflectionMm: 0.1,
        angularDeflectionRad: 0.5,
        nodeCount: 28,
      });
    });

    test('parts.glb: metres, Y up; P-001 bounds are its box, (x, y, z) mm -> (x, z, -y) / 1000', async () => {
      const read = await readGlb(path.join(out, 'parts.glb'));
      // P-001 lies along X: 473.4 mm long, 60 mm deep from y = 290 to 350, 45 mm high.
      const p001 = positionBounds(read.gltf, 'P-001');
      const expected = { min: [-0.236714, 0, -0.35], max: [0.236714, 0.045, -0.29] };
      for (const axis of [0, 1, 2]) {
        expect(p001.min[axis]).toBeCloseTo(expected.min[axis] ?? Number.NaN, 5);
        expect(p001.max[axis]).toBeCloseTo(expected.max[axis] ?? Number.NaN, 5);
      }
      // Every part: the mesh bounds are the exact box mapped by the convention, within the
      // 0.1 mm tessellation deflection (the triangulation never lies outside the surface).
      for (const part of geometry.parts) {
        const box = part.measures?.axisAlignedBox;
        if (box === undefined) throw new Error(`${part.crafterId} has no box`);
        const b = positionBounds(read.gltf, part.crafterId);
        const mapped = {
          min: [box.minMm[0] / 1000, box.minMm[2] / 1000, -box.maxMm[1] / 1000],
          max: [box.maxMm[0] / 1000, box.maxMm[2] / 1000, -box.minMm[1] / 1000],
        };
        for (const axis of [0, 1, 2]) {
          expect(Math.abs((b.min[axis] ?? 0) - (mapped.min[axis] ?? 0)), part.crafterId).toBeLessThan(1e-4);
          expect(Math.abs((b.max[axis] ?? 0) - (mapped.max[axis] ?? 0)), part.crafterId).toBeLessThan(1e-4);
        }
      }
    });

    test('parts.glb: triangles face outwards (mesh volume close to solid volume)', async () => {
      // A mesh facing inwards has a volume near -100 % of the solid's. A curved face is drawn
      // with facets at most 0.5 rad apart (spike S5), so a thin round part's mesh is a polygon a
      // little smaller than its circle: the 1.5 mm suspension cables lose about 1 %. Flat parts
      // stay exact. 3 % allows the polygon and nothing else.
      const read = await readGlb(path.join(out, 'parts.glb'));
      const deviations: [string, number][] = [];
      for (const part of geometry.parts) {
        const volumeM3 = meshVolume(read, part.crafterId);
        const solidM3 = (part.measures?.volumeMm3 ?? Number.NaN) / 1e9;
        const deviation = Math.abs(volumeM3 / solidM3 - 1);
        deviations.push([part.crafterId, deviation]);
        expect(deviation, part.crafterId).toBeLessThan(0.03);
      }
      // The ring segments are flat-faced apart from one 5 mm hole: their meshes stay exact.
      for (const [id, deviation] of deviations.filter(([id]) => ids(1, 6).includes(id))) {
        expect(deviation, id).toBeLessThan(0.002);
      }
    });

    test('parts.glb: curved faces are not over-tessellated (spike S5)', async () => {
      // Before the angular deflection the 28 parts were 4,992 triangles, almost all of them on
      // the round cables, grippers and holes. The count must not creep back.
      const { gltf } = await readGlb(path.join(out, 'parts.glb'));
      let triangles = 0;
      for (const mesh of gltf.meshes ?? []) {
        for (const primitive of mesh.primitives) {
          const indices = primitive.indices === undefined ? undefined : gltf.accessors?.[primitive.indices];
          triangles += (indices?.count ?? 0) / 3;
        }
      }
      expect(triangles).toBeGreaterThan(0);
      expect(triangles).toBeLessThan(4992);
    });

    test('import leaves the model byte-identical', async () => {
      expect(await sha256OfFile(modelPath)).toBe(committedFixtureSha256[hexPendantPath]);
    });

    test('after a parameter change the affected parts change fingerprints and the rest do not', async () => {
      const changed = await importOk(
        await variant(modelPath, [{ op: 'set-parameter', alias: 'ring_af', expression: '800 mm' }]),
      );
      const before = byId(geometry);
      const after = byId(changed);
      for (const id of [...ids(1, 6), ...ids(8, 20)]) {
        expect(after.get(id)?.shapeFingerprint, id).not.toBe(before.get(id)?.shapeFingerprint);
        expect(after.get(id)?.placementFingerprint, id).not.toBe(before.get(id)?.placementFingerprint);
      }
      // The cable grippers keep their shape but move outwards with the ring.
      for (const id of ids(25, 27)) {
        expect(after.get(id)?.shapeFingerprint, id).toBe(before.get(id)?.shapeFingerprint);
        expect(after.get(id)?.placementFingerprint, id).not.toBe(before.get(id)?.placementFingerprint);
      }
      // The canopy and the driver do not depend on ring_af.
      for (const id of ['P-007', 'P-021']) {
        expect(after.get(id)?.shapeFingerprint, id).toBe(before.get(id)?.shapeFingerprint);
        expect(after.get(id)?.placementFingerprint, id).toBe(before.get(id)?.placementFingerprint);
      }
      // Segments 2 to 6 stay congruent with each other.
      for (const id of ids(3, 6)) {
        expect(after.get(id)?.shapeFingerprint).toBe(after.get('P-002')?.shapeFingerprint);
      }
    });

    test('a copy with one CrafterId duplicated fails and names both objects', async () => {
      const duplicated = await variant(modelPath, [
        { op: 'set-crafter-id', objectName: 'Segment2', crafterId: 'P-001' },
      ]);
      const out = await outputDir();
      const outcome = await bridge.importModel({ modelPath: duplicated, outputDir: out });
      expect(outcome).toMatchObject({
        ok: false,
        reason: 'duplicate-ids',
        duplicates: [{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment2'] }],
      });
      expect(existsSync(path.join(out, 'geometry.json'))).toBe(false);
    });
  });

  test('pinwheel lamp: no parts, six unlinked solids, a GLB with no part nodes and six unlinked ones (D24)', async () => {
    const out = await outputDir();
    const geometry = await importOk(await copyOf(pinwheelLampPath), out);
    const read = await readGlb(path.join(out, 'parts.glb'));
    const nodes = read.gltf.nodes ?? [];
    expect(nodes.filter((n) => kindOf(n) === 'part')).toEqual([]);
    expect(geometry.mesh.nodeCount).toBe(0);
    // The unlinked solids, after the parts, by object name, marked and carrying the object name.
    expect(nodes.map((n) => [n.name, n['extras']])).toEqual(
      geometry.unlinkedSolids.map((u) => [
        `unlinked:${u.objectName}`,
        { crafter: { kind: 'unlinked', objectName: u.objectName } },
      ]),
    );
    expect(read.gltf.scenes?.[0]?.nodes).toEqual(nodes.map((_, i) => i));
    // Same convention as the parts: the mesh box is the solid's box mapped, and it faces outwards.
    for (const solid of geometry.unlinkedSolids) {
      const name = `unlinked:${solid.objectName}`;
      const box = solid.measures.axisAlignedBox;
      const b = positionBounds(read.gltf, name);
      expect(Math.abs((b.min[0] ?? 0) - box.minMm[0] / 1000), name).toBeLessThan(1e-4);
      expect(Math.abs((b.max[1] ?? 0) - box.maxMm[2] / 1000), name).toBeLessThan(1e-4);
      expect(Math.abs((b.min[2] ?? 0) + box.maxMm[1] / 1000), name).toBeLessThan(1e-4);
      expect(Math.abs(meshVolume(read, name) / (solid.measures.volumeMm3 / 1e9) - 1), name).toBeLessThan(
        0.002,
      );
    }
    // Deterministic with unlinked nodes too.
    const again = await outputDir();
    await importOk(await copyOf(pinwheelLampPath), again);
    expect(
      (await readFile(path.join(again, 'parts.glb'))).equals(await readFile(path.join(out, 'parts.glb'))),
    ).toBe(true);
    expect(geometry.parts).toEqual([]);
    expect(geometry.unlinkedSolids.map((u) => u.objectName)).toEqual([
      'Globe',
      'Plank1',
      'Plank2',
      'Plank3',
      'Plank4',
      'StoneBase',
    ]);
    expect(geometry.helperCount).toBe(0);
    const sizes = new Map(
      geometry.unlinkedSolids.map((u) => [u.objectName, u.measures.finishedSize?.sizesMm]),
    );
    const near = (actual: readonly number[] | undefined, expected: readonly number[]) => {
      expect(actual).toHaveLength(3);
      expected.forEach((v, i) => {
        expect(Math.abs((actual?.[i] ?? Number.NaN) - v)).toBeLessThanOrEqual(0.1);
      });
    };
    for (const plank of ['Plank1', 'Plank2', 'Plank3', 'Plank4']) {
      near(sizes.get(plank), [22, 140, 1400]);
    }
    near(sizes.get('StoneBase'), [60, 320, 320]);
    near(sizes.get('Globe'), [220, 220, 220]);
    expect(geometry.parameters.find((p) => p.alias === 'plank_length')).toMatchObject({
      value: 1400,
      unit: 'mm',
      comment: null,
    });
  });

  test('a missing model is a typed failure', async () => {
    const dir = await tempDir();
    temporary.push(dir);
    const outcome = await bridge.importModel({
      modelPath: path.join(dir, 'nothing-here.FCStd'),
      outputDir: path.join(dir, 'derived'),
    });
    expect(outcome).toMatchObject({ ok: false, reason: 'model-not-found' });
  });

  test('a job past its timeout is killed, nothing survives, and the next queued job runs', async () => {
    const sleeping = bridge.runner.run({
      script: 'testing/crafter_test_sleep.py',
      input: { seconds: 60 },
      valueSchema: z.unknown(),
      timeoutMs: 1_500,
    });
    const next = bridge.runner.run({
      script: 'testing/crafter_test_echo.py',
      input: { after: 'timeout' },
      valueSchema: z.object({ echo: z.object({ after: z.string() }), pid: z.number() }),
    });
    const [slept, echoed] = await Promise.all([sleeping, next]);
    expect(slept).toMatchObject({ ok: false, reason: 'timeout', timeoutMs: 1_500 });
    expect(slept.diagnostics.wallMs).toBeLessThan(10_000);
    const pid = slept.diagnostics.pid;
    expect(pid).not.toBeNull();
    if (pid !== null) expect(processGroupAlive(pid)).toBe(false);
    // The job folder is gone; only the kept log of the failed job remains, in logDir.
    const log = slept.diagnostics.logPath;
    expect(log).not.toBeNull();
    if (log !== null) {
      expect(path.dirname(log)).toBe(logDir);
      expect(existsSync(path.join(tmpdir(), path.basename(log, '.log')))).toBe(false);
      await rm(log, { force: true });
    }
    expect(echoed).toMatchObject({ ok: true, value: { echo: { after: 'timeout' } } });
  });

  test('a job script that raises is a failure, although freecadcmd would exit 0', async () => {
    const outcome = await bridge.runner.run({
      script: 'testing/crafter_test_raise.py',
      input: {},
      valueSchema: z.unknown(),
    });
    expect(outcome).toMatchObject({ ok: false, reason: 'script-error', errorType: 'ValueError' });
    if (outcome.diagnostics.logPath !== null) await rm(outcome.diagnostics.logPath);
  });

  test('a process that ends with exit code 0 and no result file is a failure', async () => {
    const outcome = await bridge.runner.run({
      script: 'testing/crafter_test_no_result.py',
      input: {},
      valueSchema: z.unknown(),
    });
    expect(outcome).toMatchObject({
      ok: false,
      reason: 'no-result-file',
      diagnostics: { exitCode: 0 },
    });
    if (outcome.diagnostics.logPath !== null) await rm(outcome.diagnostics.logPath);
  });

  test('a script outside the bridge folder is refused', async () => {
    const outcome = await bridge.runner.run({
      script: '../src/index.ts',
      input: {},
      valueSchema: z.unknown(),
    });
    expect(outcome).toMatchObject({ ok: false, reason: 'job-failed', code: 'unknown-script' });
    if (outcome.diagnostics.logPath !== null) await rm(outcome.diagnostics.logPath);
  });

  test('a different expected FreeCAD version is refused before the job runs', async () => {
    const strict = createBridge({ freecadcmdPath, expectedMajorMinor: '26.2', logDir });
    const out = await outputDir();
    const outcome = await strict.importModel({
      modelPath: await copyOf(hexPendantPath),
      outputDir: out,
    });
    expect(outcome).toMatchObject({
      ok: false,
      reason: 'version-mismatch',
      expected: '26.2',
      found: '26.3',
    });
    expect(existsSync(out)).toBe(false);
    if (outcome.diagnostics.logPath !== null) await rm(outcome.diagnostics.logPath);
  });
});

// These run last and also run when FreeCAD tests are skipped.
describe('after the suite', () => {
  test(`FreeCAD integration tests ${skipFreecad ? 'were SKIPPED (CRAFTER_SKIP_FREECAD=1)' : 'ran'}`, () => {
    if (skipFreecad) console.warn(skipNotice);
    expect(skipFreecad || existsSync(freecadcmdPath)).toBe(true);
  });

  test('no __pycache__ under packages/bridge/freecad', async () => {
    expect(await findPycache(freecadFolder)).toEqual([]);
  });

  test('the committed fixtures are byte-identical', async () => {
    for (const [file, sha] of Object.entries(committedFixtureSha256)) {
      expect(await sha256OfFile(file), file).toBe(sha);
    }
  });

  test('no job log of this suite went to the system temporary folder', async () => {
    const ours = new Set(await readdir(logDir));
    const leaked = (await readdir(tmpdir())).filter((name) => ours.has(name));
    expect(leaked).toEqual([]);
    await rm(logDir, { recursive: true, force: true });
    expect(existsSync(logDir)).toBe(false);
  });
});
