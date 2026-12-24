// The reconcile screen's hooks, as the plain query and mutation options they are built from, run
// with a plain QueryClient against a stubbed fetch: what each asks the server, and what it does after.
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { postCommand } from './client.ts';
import { commandMutation, importModelMutation, reconciliationQuery } from './reconcile.ts';
import { adoptPartsResponseSchema } from '@crafter/schema/api';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Call = { url: string; init: RequestInit | undefined };

function stub(status: number, body: unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    );
  });
  return calls;
}

const reconciled = {
  ok: true,
  designCode: 'PW-001',
  modelState: 'imported',
  importedSha256: 'a'.repeat(64),
  lastImport: {
    importedAt: '2026-12-24T16:42:00.000Z',
    freecadVersion: '26.3.0',
    modelFileName: 'model.FCStd',
    helperCount: 0,
    parameterCount: 7,
    staleObjectNames: [],
  },
  nextPartCodes: ['P-001'],
  reconciliation: {
    status: 'reconciled',
    counts: {
      unchanged: 0,
      shapeChanged: 0,
      moved: 0,
      toAdopt: 0,
      unlinked: 1,
      missing: 0,
      identicalGroups: 0,
    },
    unchanged: [],
    shapeChanged: [],
    moved: [],
    toAdopt: [],
    unlinked: [
      {
        objectName: 'Globe',
        label: 'Frosted globe',
        typeId: 'Part::Sphere',
        shapeFingerprint: 'v1:globe',
        finishedSize: null,
        suggestedPartCodes: [],
        sameShapeAs: [],
      },
    ],
    missing: [],
    identicalGroups: [],
  },
  modelCheck: { unsupportedObjects: [], conventionFindings: [] },
};

describe('the reconciliation read', () => {
  test('asks for the design by code and parses the answer', async () => {
    const calls = stub(200, reconciled);
    const result = await new QueryClient().query(reconciliationQuery('PW-001'));
    expect(calls.map((c) => c.url)).toEqual(['/api/designs/PW-001/reconciliation']);
    expect(result).toMatchObject({ ok: true, value: { nextPartCodes: ['P-001'] } });
  });

  test('a typed failure comes back as a result with its detail, not as an error', async () => {
    stub(409, { ok: false, reason: 'not-imported', message: 'Import the model of PW-001.' });
    const result = await new QueryClient().query(reconciliationQuery('PW-001'));
    expect(result).toMatchObject({ ok: false, reason: 'not-imported', detail: { reason: 'not-imported' } });
  });
});

describe('commands', () => {
  test('postCommand sends JSON to /api/commands/<name> and parses the answer', async () => {
    const calls = stub(200, { ok: true, designCode: 'HX-001', adopted: [], unmapped: [] });
    const result = await postCommand(
      'adoptParts',
      { designCode: 'HX-001', codes: ['P-001'] },
      adoptPartsResponseSchema,
    );
    expect(result.ok).toBe(true);
    expect(calls[0]?.url).toBe('/api/commands/adoptParts');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(JSON.parse(calls[0]?.init?.body as string)).toEqual({ designCode: 'HX-001', codes: ['P-001'] });
  });

  test('a stamp refused for a real library keeps its reason for the screen', async () => {
    stub(403, { ok: false, reason: 'stamping-disabled', message: 'Not in this library.' });
    const queryClient = new QueryClient();
    const options = commandMutation(queryClient, 'confirmUnlinkedSolids', adoptPartsResponseSchema);
    const result = await options.mutationFn({ designCode: 'PW-001', objectNames: ['Globe'] });
    expect(result).toMatchObject({ ok: false, reason: 'stamping-disabled' });
  });

  test('after a command or an import, every read is stale, so the screens read again', async () => {
    stub(200, reconciled);
    const queryClient = new QueryClient();
    await queryClient.query(reconciliationQuery('PW-001'));
    const key = reconciliationQuery('PW-001').queryKey;
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    await importModelMutation(queryClient, 'PW-001').onSettled();
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  });

  test('the import is one keyed mutation, so the shell and the screen see the same attempt', () => {
    expect(importModelMutation(new QueryClient(), 'HX-001').mutationKey).toEqual([
      'command',
      'importModel',
      'HX-001',
    ]);
  });
});
