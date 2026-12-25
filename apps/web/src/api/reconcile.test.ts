// The hooks behind the reconcile screen, the shell and the model view, as the plain query and
// mutation options they are built from, run with a plain QueryClient against a stubbed fetch: what
// each asks the server, the one failure shape, and what each command makes stale.
import {
  adoptPartsResponseSchema,
  type DesignPartsResponse,
  type PartRecordResponse,
} from '@crafter/schema/api';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { postCommand } from './command.ts';
import { cutListPrintQuery, cutListQuery } from './cut-list.ts';
import { designKeys, importModelKey, importModelMutation, reconciliationQuery } from './designs.ts';
import { partCommandMutation, partKeys, withLayer } from './parts.ts';
import { commandMutation } from './reconcile.ts';
import { setAuthorMutation, settingsKeys } from './settings.ts';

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
  test('one read for the shell, the model view and the reconcile screen, under the design', async () => {
    const calls = stub(200, reconciled);
    const result = await new QueryClient().query(reconciliationQuery('PW-001'));
    expect(calls.map((c) => c.url)).toEqual(['/api/designs/PW-001/reconciliation']);
    expect(result).toMatchObject({ ok: true, value: { nextPartCodes: ['P-001'] } });
    expect(reconciliationQuery('PW-001').queryKey).toEqual(designKeys.reconciliation('PW-001'));
    expect(reconciliationQuery('PW-001').queryKey.slice(0, 2)).toEqual(designKeys.design('PW-001'));
  });

  test('a typed failure comes back as a result, not as an error', async () => {
    stub(409, { ok: false, reason: 'not-imported', message: 'Import the model of PW-001.' });
    const result = await new QueryClient().query(reconciliationQuery('PW-001'));
    expect(result).toEqual({ ok: false, reason: 'not-imported', message: 'Import the model of PW-001.' });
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

  test("a refusal comes back with the API's whole failure, for the screen to say what to do", async () => {
    stub(422, {
      ok: false,
      reason: 'stamp-failed',
      message: 'FreeCAD refused.',
      stampReason: 'model-stale',
      issues: ['Box'],
    });
    const options = commandMutation(new QueryClient(), 'confirmUnlinkedSolids', adoptPartsResponseSchema);
    const result = await options.mutationFn({ designCode: 'PW-001', objectNames: ['Globe'] });
    expect(result).toEqual({
      ok: false,
      failure: {
        ok: false,
        reason: 'stamp-failed',
        message: 'FreeCAD refused.',
        stampReason: 'model-stale',
        issues: ['Box'],
      },
    });
  });

  test('the import is one keyed mutation, so the shell and the screens see the same attempt', () => {
    expect(importModelMutation(new QueryClient()).mutationKey).toEqual(importModelKey);
    expect(importModelKey).toEqual(['command', 'importModel']);
  });
});

/** A client holding one fresh answer for each read of two designs and the author. */
async function filledClient(): Promise<QueryClient> {
  stub(200, { ok: true });
  const client = new QueryClient();
  const keys = [
    designKeys.list(),
    designKeys.detail('PW-001'),
    designKeys.reconciliation('PW-001'),
    partKeys.list('PW-001'),
    partKeys.record('PW-001', 'P-002'),
    partKeys.record('PW-001', 'P-003'),
    partKeys.glb('PW-001', 'a'.repeat(64)),
    cutListQuery('PW-001').queryKey,
    cutListPrintQuery('PW-001').queryKey,
    designKeys.reconciliation('HX-001'),
    cutListQuery('HX-001').queryKey,
    cutListPrintQuery('HX-001').queryKey,
    settingsKeys.author,
  ];
  for (const queryKey of keys) await client.query({ queryKey, queryFn: () => ({ ok: true }) });
  return client;
}

const stale = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => query.queryKey.join('/'))
    .sort();

describe('what each command makes stale, so no screen shows an older answer', () => {
  test('an import or a reconcile command: every read of its design but the drawing, and the list', async () => {
    for (const run of [
      (client: QueryClient) =>
        importModelMutation(client).onSettled(undefined, null, { designCode: 'PW-001' }),
      (client: QueryClient) =>
        commandMutation(client, 'confirmUnlinkedSolids', adoptPartsResponseSchema).onSettled(
          undefined,
          null,
          {
            designCode: 'PW-001',
            objectNames: ['Globe'],
          },
        ),
    ]) {
      const client = await filledClient();
      await run(client);
      expect(stale(client)).toEqual(
        [
          'designs/list',
          'designs/PW-001/detail',
          'designs/PW-001/reconciliation',
          'designs/PW-001/parts',
          'designs/PW-001/parts/P-002',
          'designs/PW-001/parts/P-003',
          'designs/PW-001/cut-list',
          'designs/PW-001/cut-list/print',
        ].sort(),
      );
    }
  });

  test('a part edit: that part is answered, the rest of its design is read again, the cut list included', async () => {
    const client = await filledClient();
    const command = {
      name: 'setPartKind',
      request: { designCode: 'PW-001', code: 'P-002', kind: 'made' },
    } as const;
    await partCommandMutation(client).onSuccess({ ok: true, value: reconciledRecord }, command);
    expect(stale(client)).toEqual(
      [
        'designs/PW-001/detail',
        'designs/PW-001/reconciliation',
        'designs/PW-001/parts',
        'designs/PW-001/parts/P-003',
        'designs/PW-001/cut-list',
        'designs/PW-001/cut-list/print',
      ].sort(),
    );
    expect(client.getQueryData(partKeys.record('PW-001', 'P-002'))).toEqual({
      ok: true,
      value: reconciledRecord,
    });
  });

  test('a change of layer moves the part, and the parts that follow it, in the list at once', () => {
    const listed = (code: string, layerCode: string) =>
      ({ code, layerCode }) as unknown as DesignPartsResponse['parts'][number];
    const list = {
      ok: true,
      parts: [listed('P-001', 'wood'), listed('P-002', 'wood'), listed('P-003', 'wood')],
    } as unknown as DesignPartsResponse;
    const answered = (code: string, role: 'leader' | 'none', memberCodes: string[]) =>
      ({ code, layerCode: 'stone', group: { role, memberCodes } }) as unknown as PartRecordResponse['part'];
    const layersAfter = (part: PartRecordResponse['part']) =>
      withLayer(list, part).parts.map((p) => `${p.code} ${p.layerCode}`);
    expect(layersAfter(answered('P-001', 'none', []))).toEqual(['P-001 stone', 'P-002 wood', 'P-003 wood']);
    expect(layersAfter(answered('P-002', 'leader', ['P-002', 'P-003']))).toEqual([
      'P-001 wood',
      'P-002 stone',
      'P-003 stone',
    ]);
  });

  test('the author: the setting and every printed title block', async () => {
    const client = await filledClient();
    await setAuthorMutation(client).onSettled();
    expect(stale(client)).toEqual(
      ['designs/HX-001/cut-list/print', 'designs/PW-001/cut-list/print', 'settings/author'].sort(),
    );
  });
});

/** Stands for a part record: the cache holds whatever the command answered. */
const reconciledRecord = { stands: 'for the record' } as never;
