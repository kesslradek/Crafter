/**
 * The server's settings from the environment, parsed once at start. Documented in README.md.
 */
import { z } from 'zod';
import { entryFileName, isWebAppBuild } from './web-app.ts';

/** Port when `CRAFTER_SERVER_PORT` is not set. Vite's development server proxies `/api` here. */
export const defaultServerPort = 4310;

const envSchema = z.object({
  CRAFTER_SERVER_PORT: z.coerce.number().int().min(1).max(65_535).default(defaultServerPort),
  /** `1` registers the development routes (`/api/dev/…`). Anything else, or unset, leaves them out. */
  CRAFTER_DEV_ROUTES: z.string().optional(),
  /** `1` adds the reference fixtures as designs at start (`demo-designs.ts`). Only with a temporary library. */
  CRAFTER_DEMO_DESIGNS: z.string().optional(),
  CRAFTER_TEMP_LIBRARY: z.string().optional(),
  /** The built web app to serve beside the API (`web-app.ts`); `pnpm start` sets it. */
  CRAFTER_WEB_APP_FOLDER: z.string().optional(),
});

export interface ServerConfig {
  /** Always the loopback address (guidelines section 11). LAN mode does not exist yet. */
  readonly hostname: '127.0.0.1';
  readonly port: number;
  readonly devRoutes: boolean;
  /** Add the reference fixtures as designs at start. Never true without a temporary library. */
  readonly demoDesigns: boolean;
  /** The built web app's folder, absolute, holding `index.html`; null: the API only. */
  readonly webAppFolder: string | null;
}

export type ConfigResult = { ok: true; config: ServerConfig } | { ok: false; message: string };

export function readConfig(env: Readonly<Record<string, string | undefined>>): ConfigResult {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    return {
      ok: false,
      message: `CRAFTER_SERVER_PORT must be a whole number from 1 to 65535; it is "${env['CRAFTER_SERVER_PORT'] ?? ''}".`,
    };
  }
  const demoDesigns = parsed.data.CRAFTER_DEMO_DESIGNS === '1';
  if (demoDesigns && parsed.data.CRAFTER_TEMP_LIBRARY !== '1') {
    return {
      ok: false,
      message:
        'CRAFTER_DEMO_DESIGNS=1 adds the test fixtures as designs, and that is only done in a throwaway library. ' +
        'Set CRAFTER_TEMP_LIBRARY=1 as well, or leave CRAFTER_DEMO_DESIGNS unset to open your own library.',
    };
  }
  const webAppFolder = parsed.data.CRAFTER_WEB_APP_FOLDER;
  if (webAppFolder !== undefined && webAppFolder !== '' && !isWebAppBuild(webAppFolder)) {
    return {
      ok: false,
      message: `CRAFTER_WEB_APP_FOLDER must be the absolute path of a build of the web app, a folder holding ${entryFileName}; "${webAppFolder}" is not. Build it with \`pnpm --filter @crafter/web build\`, or start with \`pnpm start\`, which builds it.`,
    };
  }
  return {
    ok: true,
    config: {
      hostname: '127.0.0.1',
      port: parsed.data.CRAFTER_SERVER_PORT,
      devRoutes: parsed.data.CRAFTER_DEV_ROUTES === '1',
      demoDesigns,
      webAppFolder: webAppFolder === undefined || webAppFolder === '' ? null : webAppFolder,
    },
  };
}
