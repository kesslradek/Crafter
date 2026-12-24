import { describe, expect, test } from 'vitest';
import { parsePartsGlb } from './model.ts';

/** A GLB as the bridge writes it (packages/bridge/README.md): one node and one mesh per item, extras naming its kind. */
function glb(nodes: readonly { name: string; extras?: unknown; offsetM: number }[]): ArrayBuffer {
  const triangle = (dx: number) => [dx, 0, 0, dx + 0.1, 0, 0, dx, 0.1, 0];
  const positions = new Float32Array(nodes.flatMap((n) => triangle(n.offsetM)));
  const indices = new Uint16Array([0, 1, 2, 0]); // padded to 4 bytes
  const bin = new Uint8Array(positions.byteLength + indices.byteLength);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(indices.buffer), positions.byteLength);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes: nodes.map((n, i) => ({
      name: n.name,
      mesh: i,
      ...(n.extras === undefined ? {} : { extras: n.extras }),
    })),
    meshes: nodes.map((n, i) => ({
      name: n.name,
      primitives: [{ attributes: { POSITION: i }, indices: nodes.length }],
    })),
    accessors: [
      ...nodes.map((n, i) => ({
        bufferView: 0,
        byteOffset: i * 36,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [n.offsetM, 0, 0],
        max: [n.offsetM + 0.1, 0.1, 0],
      })),
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: 6 },
    ],
    buffers: [{ byteLength: bin.byteLength }],
  };
  let text = JSON.stringify(json);
  while (text.length % 4 !== 0) text += ' ';
  const jsonBytes = new TextEncoder().encode(text);
  const total = 12 + 8 + jsonBytes.byteLength + 8 + bin.byteLength;
  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20, jsonBytes.byteLength).set(jsonBytes);
  const binStart = 20 + jsonBytes.byteLength;
  view.setUint32(binStart, bin.byteLength, true);
  view.setUint32(binStart + 4, 0x004e4942, true);
  new Uint8Array(out, binStart + 8, bin.byteLength).set(bin);
  return out;
}

describe('parsePartsGlb', () => {
  test('tells parts from solids with no ID by their extras, not their names', async () => {
    const result = await parsePartsGlb(
      glb([
        { name: 'P-001', extras: { crafter: { kind: 'part', crafterId: 'P-001' } }, offsetM: 0 },
        {
          name: 'unlinked:Plank1',
          extras: { crafter: { kind: 'unlinked', objectName: 'Plank1' } },
          offsetM: 1,
        },
      ]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.model.parts.map((p) => p.id)).toEqual(['P-001']);
    expect(result.model.unlinked.map((u) => u.objectName)).toEqual(['Plank1']);
    expect(result.model.parts[0]?.geometry.boundsTree).toBeDefined();
    // The box holds both: the unlinked solid is drawn in place.
    expect(result.model.box.max.x).toBeCloseTo(1.1);
  });

  test('refuses a mesh that carries no kind', async () => {
    const result = await parsePartsGlb(glb([{ name: 'P-001', offsetM: 0 }]));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? '' : result.message).toContain('P-001');
  });

  test('refuses a part whose ID is not a part code', async () => {
    const result = await parsePartsGlb(
      glb([{ name: 'x', extras: { crafter: { kind: 'part', crafterId: 'Box' } }, offsetM: 0 }]),
    );
    expect(result.ok).toBe(false);
  });
});
