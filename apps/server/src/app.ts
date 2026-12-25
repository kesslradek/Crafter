/**
 * The Hono application: routes only, no network. `main.ts` binds it to 127.0.0.1; tests call
 * `app.request()` directly.
 *
 * Reads and commands are separate (guidelines section 8, rule 2); the product's routes are in
 * `design-routes.ts`, with the URL convention in the README. The development part list runs the `import` job on first use: that builds derived data (the
 * `derived/` cache, guidelines section 2, rule 3) and writes nothing to the database.
 */
import { readFile } from 'node:fs/promises';
import { layer, type Library } from '@crafter/schema';
import { devFixtureNameSchema, glbMediaType, type DevPartList, type Health } from '@crafter/schema/api';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { defaultMaxUploadBytes, registerDesignRoutes } from './design-routes.ts';
import type { FixtureImports } from './fixture-import.ts';
import { fail, validInput } from './http.ts';
import type { ModelImports } from './model-import.ts';
import type { StampModel } from './reconcile-commands.ts';
import { registerWebApp } from './web-app.ts';

export interface AppOptions {
  readonly library: Library;
  /** The FreeCAD `major.minor` the bridge accepts. */
  readonly freecadMajorMinor: string;
  /** The development routes, or null to leave them out. They use their own temporary library. */
  readonly devFixtures: FixtureImports | null;
  /** The import queue of this library (`createModelImports`). */
  readonly modelImports: ModelImports;
  /**
   * The bridge's `stamp`, for the reconcile commands. Null (the default): this library's models
   * are never written, and those commands refuse (`stamping-disabled`).
   */
  readonly stampModel?: StampModel | null;
  /** The server's clock. Default: the system clock. */
  readonly now?: () => Date;
  /** The largest model upload accepted, in bytes. */
  readonly maxUploadBytes?: number;
  /**
   * The folder of the built web app (`apps/web/dist`), absolute, to serve beside the API
   * (`web-app.ts`); null or absent: the API only, as in development, where Vite serves the app.
   */
  readonly webAppFolder?: string | null;
}

const fixtureParam = z.object({ fixture: devFixtureNameSchema });

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  const now = options.now ?? (() => new Date());

  app.get('/api/health', (c) => {
    const layerCount = options.library.db.select({ id: layer.id }).from(layer).all().length;
    return c.json({
      ok: true,
      layerCount,
      freecadMajorMinor: options.freecadMajorMinor,
      devRoutes: options.devFixtures !== null,
    } satisfies Health);
  });

  const fixtures = options.devFixtures;
  if (fixtures !== null) {
    app.get('/api/dev/fixtures/:fixture/parts', validInput('param', fixtureParam), async (c) => {
      const { fixture } = c.req.valid('param');
      const result = await fixtures.get(fixture);
      if (!result.ok) {
        return fail(c, 502, {
          reason: 'import-failed',
          bridgeReason: result.bridgeReason,
          message: result.message,
        });
      }
      return c.json({ ok: true, fixture, parts: [...result.parts] } satisfies DevPartList);
    });

    app.get('/api/dev/fixtures/:fixture/parts.glb', validInput('param', fixtureParam), async (c) => {
      const { fixture } = c.req.valid('param');
      const result = await fixtures.get(fixture);
      if (!result.ok) {
        return fail(c, 502, {
          reason: 'import-failed',
          bridgeReason: result.bridgeReason,
          message: result.message,
        });
      }
      const bytes = await readFile(result.glbPath);
      return c.body(new Uint8Array(bytes), 200, {
        'Content-Type': glbMediaType,
        'Cache-Control': 'no-store',
      });
    });
  }

  registerDesignRoutes(app, {
    library: options.library,
    now,
    maxUploadBytes: options.maxUploadBytes ?? defaultMaxUploadBytes,
    modelImports: options.modelImports,
    stampModel: options.stampModel ?? null,
  });

  if (options.webAppFolder != null) registerWebApp(app, options.webAppFolder);

  app.notFound((c) =>
    fail(c, 404, {
      reason: 'not-found',
      message: `There is no route ${c.req.method} ${c.req.path}.${
        fixtures === null && c.req.path.startsWith('/api/dev/')
          ? ' Development routes are off; start the server with CRAFTER_DEV_ROUTES=1.'
          : ''
      }`,
    }),
  );

  app.onError((error, c) => {
    // Hono's own refusals of a request it cannot read: malformed JSON or form data.
    if (error instanceof HTTPException && error.status === 400) {
      return fail(c, 400, {
        reason: 'invalid-request',
        message: `The request's body cannot be read: ${error.message}. Check it against the API.`,
      });
    }
    console.error(error);
    return fail(c, 500, {
      reason: 'internal',
      message: 'The server failed. This is a bug; see the server log.',
    });
  });

  return app;
}
