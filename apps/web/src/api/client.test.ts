import { devPartListSchema, glbMediaType } from '@crafter/schema/api';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { getBytes, getJson } from './client.ts';

const answer = (body: BodyInit | null, status: number, contentType: string) => () =>
  Promise.resolve(new Response(body, { status, headers: { 'content-type': contentType } }));
const json = (value: unknown, status = 200) => answer(JSON.stringify(value), status, 'application/json');

afterEach(() => {
  vi.unstubAllGlobals();
});

const list = {
  ok: true,
  fixture: 'hex-pendant',
  parts: [{ id: 'P-001', label: 'Ring segment 1', finishedSizeMm: [45, 60, 473.4], layerHint: 'wood' }],
};

describe('getJson', () => {
  test('parses a good answer with the schema', async () => {
    vi.stubGlobal('fetch', json(list));
    expect(await getJson('/x', devPartListSchema)).toEqual({ ok: true, value: list });
  });

  test("passes on the API's typed failure", async () => {
    vi.stubGlobal('fetch', json({ ok: false, reason: 'import-failed', message: 'FreeCAD failed.' }, 502));
    expect(await getJson('/x', devPartListSchema)).toEqual({
      ok: false,
      reason: 'import-failed',
      message: 'FreeCAD failed.',
      detail: { ok: false, reason: 'import-failed', message: 'FreeCAD failed.' },
    });
  });

  test('a body that breaks the contract is unexpected, not passed on', async () => {
    vi.stubGlobal('fetch', json({ ...list, parts: [{ id: 'part one' }] }));
    expect(await getJson('/x', devPartListSchema)).toMatchObject({
      ok: false,
      reason: 'unexpected-response',
    });
  });

  test('no server is unreachable, from fetch failing or from the proxy', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await getJson('/x', devPartListSchema)).toMatchObject({ ok: false, reason: 'unreachable' });
    vi.stubGlobal('fetch', answer('', 500, 'text/plain'));
    expect(await getJson('/x', devPartListSchema)).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});

describe('getBytes', () => {
  test('refuses an answer of the wrong media type', async () => {
    vi.stubGlobal('fetch', answer('<html>', 200, 'text/html'));
    expect(await getBytes('/x', glbMediaType)).toMatchObject({ ok: false, reason: 'unexpected-response' });
  });

  test('returns the bytes of the right media type', async () => {
    vi.stubGlobal('fetch', answer(new Uint8Array([0x67, 0x6c, 0x54, 0x46]), 200, glbMediaType));
    const result = await getBytes('/x', glbMediaType);
    expect(result.ok && new Uint8Array(result.value)).toEqual(new Uint8Array([0x67, 0x6c, 0x54, 0x46]));
  });
});
