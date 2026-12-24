/**
 * The Hono application: routes only, no network. `main.ts` binds it to 127.0.0.1; tests call
 * `app.request()` directly.
 *
 * Reads and commands are separate (guidelines section 8, rule 2). Today there are only reads.
 * The development part list runs the `import` job on first use: that builds derived data (the
 * `derived/` cache, guidelines section 2, rule 3) and writes nothing to the database.
 */
import { readFile } from 'node:fs/promises';
import { zValidator } from '@hono/zod-validator';
import { layer, type Library } from '@crafter/schema';
import {
  devFixtureNameSchema,
  glbMediaType,
  type ApiFailure,
  type DevPartList,
  type Health,
} from '@crafter/schema/api';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import type { FixtureImports } from './fixture-import.ts';

export interface AppOptions {
  readonly library: Library;
  /** The FreeCAD `major.minor` the bridge accepts. */
  readonly freecadMajorMinor: string;
  /** The development routes, or null to leave them out. */
  readonly devFixtures: FixtureImports | null;
}

const fail = (c: Context, status: ContentfulStatusCode, body: Omit<ApiFailure, 'ok'>) =>
  c.json({ ok: false, ...body } satisfies ApiFailure, status);

/** Route input that does not parse is a typed 400, never a 500. */
const validInput = <T extends z.ZodType>(target: 'param' | 'query', schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return fail(c, 400, {
        reason: 'invalid-request',
        message: `The request's ${target === 'param' ? 'path' : 'query'} is not valid. Check it against the API.`,
        issues: result.error.issues.map((issue) => `${issue.path.join('.') || target}: ${issue.message}`),
      });
    }
    return undefined;
  });

const fixtureParam = z.object({ fixture: devFixtureNameSchema });

export function createApp(options: AppOptions): Hono {
  const app = new Hono();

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
    console.error(error);
    return fail(c, 500, {
      reason: 'internal',
      message: 'The server failed. This is a bug; see the server log.',
    });
  });

  return app;
}
