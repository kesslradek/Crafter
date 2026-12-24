/**
 * The product's routes (apps/server/README.md, "URL convention"): reads are `GET /api/...`,
 * commands are `POST /api/commands/<commandName>`. Every input is parsed with the schema in
 * `@crafter/schema/api`; every expected failure is a typed answer.
 */
import type { Library } from '@crafter/schema';
import { designCodeSchema } from '@crafter/schema/closed-sets';
import {
  adoptPartsRequestSchema,
  confirmUnlinkedSolidsRequestSchema,
  createDesignRequestSchema,
  deletePartRequestSchema,
  importModelRequestSchema,
  reassignPartRequestSchema,
  resolveDuplicateIdRequestSchema,
  type ApiFailure,
} from '@crafter/schema/api';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { attachModel, createDesign, failure, listDesigns, readDesign } from './designs.ts';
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

  // Commands ---------------------------------------------------------------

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
