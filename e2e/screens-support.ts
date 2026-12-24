// Shared by the reconcile and cut-list browser tests (roadmap V1.7, V1.10). A design is set up
// through the server's own commands, since the screens that create one are not these; variant
// models are made by FreeCAD itself, on temporary copies, with the bridge's test job or its stamp.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { createBridge, resolveFreecadcmdPath } from '../packages/bridge/src/index.ts';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
export const fixtures = {
  hex: path.join(repoRoot, 'fixtures/hex-pendant/hex_pendant_test.FCStd'),
  pinwheel: path.join(repoRoot, 'fixtures/pinwheel-lamp/pinwheel_lamp_test.FCStd'),
  conventions: path.join(repoRoot, 'fixtures/conventions/conventions_test.FCStd'),
} as const;

export const bytesOf = (file: string): Uint8Array => new Uint8Array(readFileSync(file));

/** `POST /api/commands/<name>`, through the web server's proxy as the page reaches it. */
export async function command(request: APIRequestContext, name: string, body: unknown) {
  const response = await request.post(`/api/commands/${name}`, { data: body });
  return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
}

/** A design with a model attached, and imported unless `imported` is false. */
export async function designWithModel(
  request: APIRequestContext,
  code: string,
  name: string,
  model: Uint8Array,
  { imported = true }: { imported?: boolean } = {},
): Promise<void> {
  expect((await command(request, 'createDesign', { code, name })).status).toBe(200);
  await attach(request, code, model);
  if (imported) await importModel(request, code);
}

export async function attach(request: APIRequestContext, code: string, model: Uint8Array): Promise<void> {
  const response = await request.post('/api/commands/attachModel', {
    multipart: {
      designCode: code,
      file: { name: 'model.FCStd', mimeType: 'application/octet-stream', buffer: Buffer.from(model) },
    },
  });
  expect(response.status()).toBe(200);
}

/** Imports the model; a stop on duplicated IDs answers 422 and is returned, not thrown. */
export async function importModel(request: APIRequestContext, code: string): Promise<number> {
  return (await command(request, 'importModel', { designCode: code })).status;
}

/** The parts of the reconciliation read these tests look at. */
export interface ReconciliationView {
  readonly status: 'stopped' | 'reconciled';
  readonly unchanged?: readonly { code: string; objectName: string }[];
  readonly toAdopt?: readonly { code: string; hasValidCode: boolean }[];
  readonly unlinked?: readonly { objectName: string }[];
  readonly missing?: readonly { code: string }[];
  readonly shapeChanged?: readonly { code: string }[];
  readonly moved?: readonly { code: string }[];
}

export async function reconciliationOf(
  request: APIRequestContext,
  code: string,
): Promise<ReconciliationView> {
  const response = await request.get(`/api/designs/${code}/reconciliation`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { reconciliation: ReconciliationView }).reconciliation;
}

/** Adopts every part the model carries, as a first import of the hex pendant needs. */
export async function adoptAll(request: APIRequestContext, code: string): Promise<void> {
  const found = await reconciliationOf(request, code);
  const codes = (found.toAdopt ?? []).filter((p) => p.hasValidCode).map((p) => p.code);
  expect((await command(request, 'adoptParts', { designCode: code, codes })).status).toBe(200);
}

const bridge = createBridge({ freecadcmdPath: resolveFreecadcmdPath() });
const temporary: string[] = [];

/** Removes the temporary folders the variants were made in. Call it in `afterAll`. */
export function removeVariantFolders(): void {
  for (const folder of temporary.splice(0)) rmSync(folder, { recursive: true, force: true });
}

const tempFolder = (prefix: string): string => {
  const folder = mkdtempSync(path.join(tmpdir(), prefix));
  temporary.push(folder);
  return folder;
};

/** The test job's value. The root workspace has no Zod, so this is the one method the runner calls. */
const targetPathSchema = {
  safeParse: (value: unknown) =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { targetPath?: unknown }).targetPath === 'string'
      ? { success: true as const, data: value as { targetPath: string } }
      : { success: false as const, error: new Error('no targetPath') },
} as unknown as Parameters<typeof bridge.runner.run>[0]['valueSchema'];

/** A variant of a model made by FreeCAD from a temporary copy (the bridge's test job). */
export async function variantOf(source: Uint8Array, changes: readonly object[]): Promise<Uint8Array> {
  const folder = tempFolder('crafter-e2e-variant-');
  const sourcePath = path.join(folder, 'source.FCStd');
  writeFileSync(sourcePath, source);
  const outcome = await bridge.runner.run({
    script: 'testing/crafter_test_variant.py',
    input: { sourcePath, targetPath: path.join(folder, 'variant.FCStd'), changes },
    valueSchema: targetPathSchema,
  });
  if (!outcome.ok) throw new Error(`variant failed: ${outcome.reason}: ${outcome.message}`);
  return bytesOf((outcome.value as { targetPath: string }).targetPath);
}

/** A copy of a model with the IDs of some objects cleared, by the `stamp` job on a temporary copy. */
export async function withIdsCleared(
  source: Uint8Array,
  objectNames: readonly string[],
): Promise<Uint8Array> {
  const folder = path.join(tempFolder('crafter-e2e-cleared-'), 'model');
  mkdirSync(folder);
  const modelPath = path.join(folder, 'model.FCStd');
  writeFileSync(modelPath, source);
  const outcome = await bridge.stampModel({
    modelPath,
    expectedSha256: createHash('sha256').update(source).digest('hex'),
    operations: objectNames.map((objectName) => ({ op: 'clear', objectName })),
  });
  if (!outcome.ok) throw new Error(`clear failed: ${outcome.reason}: ${outcome.message}`);
  return bytesOf(modelPath);
}

/** Whether the page scrolls sideways: at phone width it must not. */
export const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

const partCodes = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `P-${String(from + i).padStart(3, '0')}`);

/**
 * The owner's record of the adopted hex pendant, as commands (as apps/server's cut-list test makes
 * it): the five identical groups, the materials the model's hints name, the grippers bought. The
 * canopy's grain, the LED strip's length and the moisture content are left to choose.
 */
export async function recordHexPendant(request: APIRequestContext, code: string): Promise<void> {
  for (const codes of [
    partCodes(2, 6),
    partCodes(8, 13),
    partCodes(14, 19),
    partCodes(22, 24),
    partCodes(25, 27),
  ]) {
    expect((await command(request, 'confirmIdenticalGroup', { designCode: code, codes })).status).toBe(200);
  }
  const material = async (name: string): Promise<string> => {
    const listed = await request.get('/api/materials');
    const known = ((await listed.json()) as { materials: { code: string; name: string }[] }).materials.find(
      (m) => m.name === name,
    );
    if (known !== undefined) return known.code;
    const created = await command(request, 'createMaterial', { name });
    expect(created.status).toBe(200);
    return (created.body['material'] as { code: string }).code;
  };
  for (const [partCode, name] of [
    ['P-008', 'Aluminium, anodised'],
    ['P-014', 'Opal polycarbonate'],
    ['P-020', '24 V LED strip, 2700 K'],
    ['P-022', 'Stainless steel wire rope'],
    ['P-028', '2-core cable, 24 V side'],
  ] as const) {
    const materialCode = await material(name);
    expect(
      (await command(request, 'setPartMaterial', { designCode: code, code: partCode, materialCode })).status,
    ).toBe(200);
  }
  expect(
    (await command(request, 'setPartKind', { designCode: code, code: 'P-025', kind: 'bought' })).status,
  ).toBe(200);
}

/** The canopy's grain along its longest side and the LED strip's length from `led_len`. */
export async function chooseCanopyGrainAndStripLength(
  request: APIRequestContext,
  code: string,
): Promise<void> {
  const record = (await (await request.get(`/api/designs/${code}/parts/P-007`)).json()) as {
    part: { fromModel: { finishedSize: { axes: number[][] } } };
  };
  const direction = record.part.fromModel.finishedSize.axes[2];
  expect(
    (await command(request, 'setGrainDirection', { designCode: code, code: 'P-007', direction })).status,
  ).toBe(200);
  expect(
    (
      await command(request, 'setLengthSource', {
        designCode: code,
        code: 'P-020',
        source: { kind: 'parameter', parameterName: 'led_len' },
      })
    ).status,
  ).toBe(200);
}
