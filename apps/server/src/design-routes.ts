/**
 * The product's routes (apps/server/README.md, "URL convention"): reads are `GET /api/...`,
 * commands are `POST /api/commands/<commandName>`. Every input is parsed with the schema in
 * `@crafter/schema/api`; every expected failure is a typed answer.
 */
import { readFile } from 'node:fs/promises';
import type { Library } from '@crafter/schema';
import { designCodeSchema, planObjectCodeSchema } from '@crafter/schema/closed-sets';
import {
  adoptPartsRequestSchema,
  confirmIdenticalGroupRequestSchema,
  confirmUnlinkedSolidsRequestSchema,
  createDesignRequestSchema,
  createMaterialRequestSchema,
  deletePartRequestSchema,
  glbMediaType,
  importModelRequestSchema,
  reassignPartRequestSchema,
  resolveDuplicateIdRequestSchema,
  setAuthorRequestSchema,
  setGrainDirectionRequestSchema,
  setLengthSourceRequestSchema,
  setPartKindRequestSchema,
  setPartLayerRequestSchema,
  setPartMaterialRequestSchema,
  setRoughSizeRequestSchema,
  splitFromIdenticalGroupRequestSchema,
  updateDesignDetailsRequestSchema,
  type ApiFailure,
  type AuthorResponse,
} from '@crafter/schema/api';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { readCutListPrint } from './cut-list-print.ts';
import {
  attachModel,
  createDesign,
  failure,
  listDesigns,
  readDesign,
  updateDesignDetails,
  type DesignRow,
} from './designs.ts';
import { createMaterial, listMaterials } from './materials.ts';
import {
  confirmIdenticalGroup,
  partsGlbPath,
  readCutList,
  readDesignParts,
  readPartRecord,
  setGrainDirection,
  setLengthSource,
  setPartKind,
  setPartLayer,
  setPartMaterial,
  setRoughSize,
  splitFromIdenticalGroup,
} from './part-records.ts';
import { readLibrarySettings, writeLibraryAuthor } from './start-library.ts';
import { answerFailure, fail, validInput } from './http.ts';
import { designBusy, type ModelImports } from './model-import.ts';
import {
  confirmUnlinkedSolids,
  deletePart,
  reassignPart,
  resolveDuplicateId,
  type CommandResult,
  type StampModel,
} from './reconcile-commands.ts';
import { adoptParts, readReconciliation } from './reconcile.ts';

export interface DesignRouteOptions {
  readonly library: Library;
  /** The server's clock: every date and time is made here (guidelines 10.2). */
  readonly now: () => Date;
  /** The largest model upload accepted, in bytes. */
  readonly maxUploadBytes: number;
  /** The import queue: `importModel` runs through it, and `attachModel` refuses while it runs. */
  readonly modelImports: ModelImports;
  /** The bridge's `stamp`, or null where models must not be written (`reconcile-commands.ts`). */
  readonly stampModel: StampModel | null;
}

/** 256 MiB: far above any model of a light fitting, low enough to stop a mistaken upload. */
export const defaultMaxUploadBytes = 256 * 1024 * 1024;

const designCodeParam = z.object({ code: designCodeSchema });
const partParam = z.object({ code: designCodeSchema, partCode: planObjectCodeSchema });

const attachModelForm = z.object({
  designCode: designCodeSchema,
  file: z.instanceof(File, { error: 'expected a file' }),
});

export function registerDesignRoutes(app: Hono, options: DesignRouteOptions): void {
  const { library, now, modelImports } = options;
  const commandOptions = { library, modelImports, stampModel: options.stampModel };
  const answer = <T extends { ok: true }>(c: Context, result: CommandResult<T>) => {
    if (result.ok) return c.json(result);
    const { status, ...rest } = result;
    return answerFailure(c, rest, status);
  };

  // Reads ------------------------------------------------------------------

  app.get('/api/designs', (c) => c.json(listDesigns(library)));

  app.get('/api/designs/:code', validInput('param', designCodeParam), (c) => {
    const result = readDesign(library, c.req.valid('param').code);
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.get('/api/designs/:code/reconciliation', validInput('param', designCodeParam), (c) => {
    const result = readReconciliation(library, c.req.valid('param').code);
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.get('/api/designs/:code/parts', validInput('param', designCodeParam), (c) => {
    const result = readDesignParts(library, c.req.valid('param').code);
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.get('/api/designs/:code/parts/:partCode', validInput('param', partParam), (c) => {
    const { code, partCode } = c.req.valid('param');
    const result = readPartRecord(library, code, partCode);
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  // The meshes of the last import (D24): parts by CrafterId, unlinked solids marked as such.
  app.get('/api/designs/:code/parts.glb', validInput('param', designCodeParam), async (c) => {
    const result = partsGlbPath(library, c.req.valid('param').code);
    if (!result.ok) return answerFailure(c, result);
    const bytes = await readFile(result.path);
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': glbMediaType, 'Cache-Control': 'no-store' });
  });

  app.get('/api/designs/:code/cut-list', validInput('param', designCodeParam), (c) => {
    const result = readCutList(library, c.req.valid('param').code);
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.get('/api/designs/:code/cut-list/print', validInput('param', designCodeParam), (c) => {
    const result = readCutListPrint(library, c.req.valid('param').code, now());
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.get('/api/materials', (c) => c.json(listMaterials(library)));

  app.get('/api/settings/author', (c) => {
    const settings = readLibrarySettings(library.folderPath);
    if (!settings.ok) return answerFailure(c, failure('settings-invalid', settings.message));
    return c.json({ ok: true, author: settings.settings.author } satisfies AuthorResponse);
  });

  // Commands ---------------------------------------------------------------

  const isHeld = (design: DesignRow) => modelImports.isHeld(design.id);
  const reply = <T extends { ok: true }>(c: Context, result: T | Parameters<typeof answerFailure>[1]) =>
    result.ok ? c.json(result) : answerFailure(c, result);

  app.post('/api/commands/setPartMaterial', validInput('json', setPartMaterialRequestSchema), (c) =>
    reply(c, setPartMaterial(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/setPartKind', validInput('json', setPartKindRequestSchema), (c) =>
    reply(c, setPartKind(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/setPartLayer', validInput('json', setPartLayerRequestSchema), (c) =>
    reply(c, setPartLayer(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/setGrainDirection', validInput('json', setGrainDirectionRequestSchema), (c) =>
    reply(c, setGrainDirection(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/setRoughSize', validInput('json', setRoughSizeRequestSchema), (c) =>
    reply(c, setRoughSize(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/setLengthSource', validInput('json', setLengthSourceRequestSchema), (c) =>
    reply(c, setLengthSource(library, c.req.valid('json'), isHeld)),
  );
  app.post(
    '/api/commands/confirmIdenticalGroup',
    validInput('json', confirmIdenticalGroupRequestSchema),
    (c) => reply(c, confirmIdenticalGroup(library, c.req.valid('json'), isHeld)),
  );
  app.post(
    '/api/commands/splitFromIdenticalGroup',
    validInput('json', splitFromIdenticalGroupRequestSchema),
    (c) => reply(c, splitFromIdenticalGroup(library, c.req.valid('json'), isHeld)),
  );
  app.post('/api/commands/createMaterial', validInput('json', createMaterialRequestSchema), (c) =>
    reply(c, createMaterial(library, c.req.valid('json'), now())),
  );
  app.post('/api/commands/updateDesignDetails', validInput('json', updateDesignDetailsRequestSchema), (c) =>
    reply(c, updateDesignDetails(library, c.req.valid('json'))),
  );
  app.post('/api/commands/setAuthor', validInput('json', setAuthorRequestSchema), (c) => {
    const written = writeLibraryAuthor(library.folderPath, c.req.valid('json').name);
    if (!written.ok) return answerFailure(c, failure('settings-invalid', written.message));
    return c.json({ ok: true, author: written.author } satisfies AuthorResponse);
  });

  app.post('/api/commands/adoptParts', validInput('json', adoptPartsRequestSchema), (c) => {
    const result = adoptParts(library, c.req.valid('json'), now(), (design) =>
      modelImports.isHeld(design.id),
    );
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  // The commands that stamp the model (V1.7): each holds the design while it runs.
  app.post(
    '/api/commands/confirmUnlinkedSolids',
    validInput('json', confirmUnlinkedSolidsRequestSchema),
    async (c) => answer(c, await confirmUnlinkedSolids(commandOptions, c.req.valid('json'), now())),
  );

  app.post('/api/commands/reassignPart', validInput('json', reassignPartRequestSchema), async (c) =>
    answer(c, await reassignPart(commandOptions, c.req.valid('json'), now())),
  );

  app.post('/api/commands/deletePart', validInput('json', deletePartRequestSchema), async (c) =>
    answer(c, await deletePart(commandOptions, c.req.valid('json'), now())),
  );

  app.post(
    '/api/commands/resolveDuplicateId',
    validInput('json', resolveDuplicateIdRequestSchema),
    async (c) => answer(c, await resolveDuplicateId(commandOptions, c.req.valid('json'), now())),
  );

  app.post('/api/commands/createDesign', validInput('json', createDesignRequestSchema), (c) => {
    const result = createDesign(library, c.req.valid('json'), now());
    return result.ok ? c.json(result) : answerFailure(c, result);
  });

  app.post('/api/commands/importModel', validInput('json', importModelRequestSchema), async (c) =>
    answer(c, await modelImports.run(c.req.valid('json').designCode)),
  );

  app.post(
    '/api/commands/attachModel',
    bodyLimit({
      maxSize: options.maxUploadBytes,
      onError: (c) =>
        fail(c, 413, {
          reason: 'payload-too-large',
          message: `The file is larger than ${Math.round(options.maxUploadBytes / 1024 / 1024)} MiB, the most the server accepts.`,
        } satisfies Omit<ApiFailure, 'ok'>),
    }),
    validInput('form', attachModelForm),
    async (c) => {
      const { designCode, file } = c.req.valid('form');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = attachModel(library, { designCode, bytes }, now(), (design) => {
        if (modelImports.isHeld(design.id)) return designBusy(design.code);
        if (modelImports.isImporting(design.id)) {
          return failure(
            'import-running',
            `${design.code} is being imported. Attach the model again when the import has finished.`,
          );
        }
        return null;
      });
      return result.ok ? c.json(result) : answerFailure(c, result);
    },
  );
}
