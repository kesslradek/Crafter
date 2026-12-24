// Route tests through `app.request()`: no network. The import tests run FreeCAD on a copy of the
// hex pendant inside a temporary library; `CRAFTER_SKIP_FREECAD=1` skips them, as in the bridge.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  createBridge,
  defaultExpectedMajorMinor,
  readGlbJson,
  resolveFreecadcmdPath,
  type ImportOutcome,
} from '@crafter/bridge';
import { apiFailureSchema, devPartListSchema, glbMediaType, healthSchema } from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { createApp } from './app.ts';
import {
  createFixtureImports,
  fixtureDesignFolder,
  fixtureModelPaths,
  type ImportModel,
} from './fixture-import.ts';
import { createModelImports } from './model-import.ts';
import { createTempLibrary, type TempLibrary } from './temp-library.ts';

const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';
const sha256 = async (file: string) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');

const libraries: TempLibrary[] = [];
afterAll(() => {
  for (const temp of libraries) temp.dispose();
});

function appWith(importModel: ImportModel | null) {
  const temp = createTempLibrary('crafter-server-test-');
  libraries.push(temp);
  const devFixtures =
    importModel === null
      ? null
      : createFixtureImports({ libraryFolder: temp.library.folderPath, importModel });
  const modelImports = createModelImports({ library: temp.library, importModel: neverCalled });
  return {
    temp,
    app: createApp({ library: temp.library, freecadMajorMinor: '26.3', devFixtures, modelImports }),
  };
}

const neverCalled: ImportModel = () => Promise.reject(new Error('import must not run in this test'));

describe('health', () => {
  test('reads the six fixed layers from the database and names the FreeCAD version', async () => {
    const { app } = appWith(null);
    const response = await app.request('/api/health');
    expect(response.status).toBe(200);
    const body = healthSchema.parse(await response.json());
    expect(body).toEqual({ ok: true, layerCount: 6, freecadMajorMinor: '26.3', devRoutes: false });
  });

  test('says when the development routes are on', async () => {
    const { app } = appWith(neverCalled);
    const body = healthSchema.parse(await (await app.request('/api/health')).json());
    expect(body.devRoutes).toBe(true);
  });
});

describe('without development routes', () => {
  test.each(['/api/dev/fixtures/hex-pendant/parts', '/api/dev/fixtures/hex-pendant/parts.glb'])(
    '%s is a typed 404 that says how to turn them on',
    async (route) => {
      const { app } = appWith(null);
      const response = await app.request(route);
      expect(response.status).toBe(404);
      const body = apiFailureSchema.parse(await response.json());
      expect(body.reason).toBe('not-found');
      expect(body.message).toContain('CRAFTER_DEV_ROUTES=1');
    },
  );
});

describe('route input', () => {
  test.each(['/api/dev/fixtures/pinwheel/parts', '/api/dev/fixtures/hex-pendant%20x/parts.glb'])(
    'an unknown fixture in %s is a typed 400 and starts no import',
    async (route) => {
      const { app } = appWith(neverCalled);
      const response = await app.request(route);
      expect(response.status).toBe(400);
      const body = apiFailureSchema.parse(await response.json());
      expect(body.reason).toBe('invalid-request');
      expect(body.issues?.[0]).toMatch(/^fixture: /);
    },
  );

  test('an unknown route is a typed 404', async () => {
    const { app } = appWith(neverCalled);
    const response = await app.request('/api/nothing');
    expect(response.status).toBe(404);
    expect(apiFailureSchema.parse(await response.json()).reason).toBe('not-found');
  });
});

describe('a failed import', () => {
  test('is a typed 502 naming the bridge reason, and the next request tries again', async () => {
    let calls = 0;
    const failing: ImportModel = () => {
      calls += 1;
      return Promise.resolve({
        ok: false,
        reason: 'freecad-not-found',
        path: '/nowhere',
        message: 'FreeCAD is not at /nowhere. Install FreeCAD 26.3 or set CRAFTER_FREECADCMD.',
        diagnostics: { pid: null, exitCode: null, signal: null, wallMs: 0, logPath: null },
      } satisfies ImportOutcome);
    };
    const { app } = appWith(failing);
    for (const expectedCalls of [1, 2]) {
      const response = await app.request('/api/dev/fixtures/hex-pendant/parts');
      expect(response.status).toBe(502);
      const body = apiFailureSchema.parse(await response.json());
      expect(body).toMatchObject({ reason: 'import-failed', bridgeReason: 'freecad-not-found' });
      expect(calls).toBe(expectedCalls);
    }
  });
});

describe.skipIf(skipFreecad)('the hex pendant, imported by FreeCAD', () => {
  const bridge = createBridge({
    freecadcmdPath: resolveFreecadcmdPath(),
    expectedMajorMinor: defaultExpectedMajorMinor,
  });
  const fixturePath = fixtureModelPaths['hex-pendant'];
  let importCalls = 0;
  const importModel: ImportModel = (input) => {
    importCalls += 1;
    return bridge.importModel(input);
  };
  const { app, temp } = appWith(importModel);
  const fixtureHashBefore = sha256(fixturePath);

  // Both routes at once, as the viewer page asks for them: one import serves both.
  const responses = Promise.all([
    app.request('/api/dev/fixtures/hex-pendant/parts'),
    app.request('/api/dev/fixtures/hex-pendant/parts.glb'),
    app.request('/api/dev/fixtures/hex-pendant/parts'),
  ]);

  test('three concurrent requests start one import', async () => {
    const all = await responses;
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(importCalls).toBe(1);
  }, 60_000);

  test('lists the 28 parts with their finished sizes', async () => {
    const [parts] = await responses;
    const body = devPartListSchema.parse(await parts.json());
    expect(body.fixture).toBe('hex-pendant');
    expect(body.parts.map((p) => p.id)).toEqual(
      Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`),
    );
    const segment = body.parts.find((p) => p.id === 'P-001');
    expect(segment?.finishedSizeMm?.[0]).toBeCloseTo(45, 2);
    expect(segment?.finishedSizeMm?.[1]).toBeCloseTo(60, 2);
    expect(segment?.finishedSizeMm?.[2]).toBeCloseTo(473.427, 2);
    expect(segment?.layerHint).not.toBeNull();
  });

  test('serves parts.glb: the glTF magic, 28 nodes named by CrafterId', async () => {
    const [, glb] = await responses;
    expect(glb.headers.get('content-type')).toBe(glbMediaType);
    const bytes = new Uint8Array(await glb.arrayBuffer());
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('glTF');
    const gltf = readGlbJson(bytes);
    expect(gltf.ok).toBe(true);
    if (!gltf.ok) return;
    expect(gltf.gltf.nodes?.map((n) => n.name)).toEqual(
      Array.from({ length: 28 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`),
    );
  });

  test('works on a copy in the library: derived/ holds the output, the fixture is unchanged', async () => {
    await responses;
    const design = fixtureDesignFolder(temp.library.folderPath, 'hex-pendant');
    await expect(readFile(path.join(design, 'derived', 'parts.glb'))).resolves.toBeInstanceOf(Buffer);
    await expect(readFile(path.join(design, 'derived', 'geometry.json'))).resolves.toBeInstanceOf(Buffer);
    expect(await sha256(path.join(design, 'model', 'model.FCStd'))).toBe(await fixtureHashBefore);
    expect(await sha256(fixturePath)).toBe(await fixtureHashBefore);
  });
});
