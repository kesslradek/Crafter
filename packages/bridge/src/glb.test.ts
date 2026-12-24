import { expect, test } from 'vitest';
import { readGlbJson } from './glb.ts';

/** A GLB built by hand: header, JSON chunk padded with spaces, BIN chunk padded with zeros. */
function glb(json: object, bin?: Uint8Array): Uint8Array {
  let text = JSON.stringify(json);
  while (text.length % 4 !== 0) text += ' ';
  const jsonBytes = new TextEncoder().encode(text);
  const binBytes = bin ?? new Uint8Array(0);
  const total = 12 + 8 + jsonBytes.length + (bin ? 8 + binBytes.length : 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  if (bin) {
    const at = 20 + jsonBytes.length;
    view.setUint32(at, binBytes.length, true);
    view.setUint32(at + 4, 0x004e4942, true);
    out.set(binBytes, at + 8);
  }
  return out;
}

test('reads the JSON chunk and the BIN chunk', () => {
  const read = readGlbJson(
    glb({ asset: { version: '2.0' }, nodes: [{ name: 'P-001', mesh: 0 }] }, new Uint8Array(8)),
  );
  expect(read.ok).toBe(true);
  if (!read.ok) return;
  expect(read.gltf.nodes?.[0]?.name).toBe('P-001');
  expect(read.bin?.byteLength).toBe(8);
});

test('a file without a BIN chunk reads with bin null', () => {
  const read = readGlbJson(glb({ asset: { version: '2.0' }, scenes: [{}] }));
  expect(read).toMatchObject({ ok: true, bin: null });
});

test('anything else is a typed failure', () => {
  expect(readGlbJson(new TextEncoder().encode('{"asset":{}} not a glb'))).toMatchObject({
    ok: false,
    reason: 'not-glb',
  });
  const truncated = glb({ asset: { version: '2.0' } }).subarray(0, 24);
  expect(readGlbJson(truncated)).toMatchObject({ ok: false, reason: 'not-glb' });
  expect(readGlbJson(glb({ nodes: 'none' }))).toMatchObject({ ok: false, reason: 'invalid-json' });
});
