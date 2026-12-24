/**
 * Helpers for the bridge's tests. Tests never touch `fixtures/` in place: every test copies the
 * file it needs into a new temporary folder first.
 */
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));

export const hexPendantPath = path.join(repoRoot, 'fixtures/hex-pendant/hex_pendant_test.FCStd');
export const hexPendantManifestPath = path.join(repoRoot, 'fixtures/hex-pendant/hex_pendant_test.parts.json');
export const pinwheelLampPath = path.join(repoRoot, 'fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd');

/** SHA-256 of the committed fixtures, as committed. The suite ends by checking them. */
export const committedFixtureSha256 = {
  [hexPendantPath]: 'b1bb8058a2a0dc3c7c44e7918fd7da0da09408f5042ba5799da3f4752e0ac0fa',
  [pinwheelLampPath]: 'd43a43e9719d58eee609861bc3ec094b880919de72cf5a0f9f7e36ff700e75a0',
} as const;

/**
 * The reference designs: four models built from pictures the owner supplied, each with part IDs and
 * import hints like the hex pendant, with their SHA-256 as committed.
 */
export const referenceDesignSha256: Readonly<Record<string, string>> = {
  [path.join(repoRoot, 'fixtures/twist-floor-lamp/twist_floor_lamp_test.FCStd')]:
    '0db74fe9331e40360b0f20d1f52c2c729ac8b3c8a8e6dd1d80e81807f463e06e',
  [path.join(repoRoot, 'fixtures/arc-floor-lamp/arc_floor_lamp_test.FCStd')]:
    '57d9716658162ce5bf13646d8c4dadd3e209299b0f76e63a9eaa6f35502e38ae',
  [path.join(repoRoot, 'fixtures/wave-shelf/wave_shelf_test.FCStd')]:
    '56906b651b8de989415e13969148bfb0fc16c064217405bd616a75835ab40ebc',
  [path.join(repoRoot, 'fixtures/square-beam-pendant/square_beam_pendant_test.FCStd')]:
    '77da765b8e2692ca6078e4344dd8ee856153eb3c2c4246a43895c0711d515c3c',
};

/** `CRAFTER_SKIP_FREECAD=1` skips every test that starts FreeCAD. */
export const skipFreecad = process.env['CRAFTER_SKIP_FREECAD'] === '1';

export async function sha256OfFile(file: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
}

/** A new, empty temporary folder. */
export function tempDir(prefix = 'crafter-bridge-test-'): Promise<string> {
  return mkdtemp(path.join(tmpdir(), prefix));
}

/** Copy a fixture into a new temporary folder and return the copy's path. */
export async function copyFixture(fixture: string, name?: string): Promise<string> {
  const dir = await tempDir();
  const target = path.join(dir, name ?? path.basename(fixture));
  await copyFile(fixture, target);
  return target;
}

/** Every `__pycache__` folder under a directory. */
export async function findPycache(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isDirectory() && entry.name === '__pycache__') {
      found.push(path.join(entry.parentPath, entry.name));
    }
  }
  return found;
}
