// The cut list's hooks as their plain options, against a stubbed fetch.
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cutListPrintQuery, cutListQuery } from './cut-list.ts';
import { designKeys } from './designs.ts';
import { authorQuery } from './settings.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stub(status: number, body: unknown): string[] {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    return Promise.resolve(
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    );
  });
  return urls;
}

describe('the cut list reads', () => {
  test('ask for the design by code; a refusal comes back typed', async () => {
    const urls = stub(409, { ok: false, reason: 'import-stopped', message: 'Settle the IDs first.' });
    const queryClient = new QueryClient();
    expect(await queryClient.query(cutListQuery('HX-001'))).toMatchObject({
      ok: false,
      reason: 'import-stopped',
    });
    expect(await queryClient.query(cutListPrintQuery('HX-001'))).toMatchObject({ ok: false });
    expect(urls).toEqual(['/api/designs/HX-001/cut-list', '/api/designs/HX-001/cut-list/print']);
  });

  test('both are keyed under the design, so a command on it makes them stale', () => {
    expect(cutListQuery('HX-001').queryKey.slice(0, 2)).toEqual(designKeys.design('HX-001'));
    expect(cutListPrintQuery('HX-001').queryKey.slice(0, 2)).toEqual(designKeys.design('HX-001'));
  });

  test('the print data is read once per print: its issue time is the server’s, for that request', () => {
    expect(cutListPrintQuery('HX-001').staleTime).toBe(Infinity);
  });

  test('the author, null until set', async () => {
    stub(200, { ok: true, author: null });
    expect(await new QueryClient().query(authorQuery)).toEqual({
      ok: true,
      value: { ok: true, author: null },
    });
  });
});
