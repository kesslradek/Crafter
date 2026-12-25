/**
 * The built web app, served by this server beside the API on the same port (`pnpm start`; README,
 * "Starting it"). Vite's production build (`apps/web/dist`) is a folder of static files: an entry
 * page, `index.html`, and hashed files under `assets/`. Nothing is fetched from outside: the
 * fonts and scripts are in that folder (guidelines section 11).
 *
 * What answers what:
 * - `/api/...` is the API only. These handlers step aside for it, so an unknown `/api/...` path is
 *   the API's typed 404, never the entry page.
 * - A file of the build is served as it is, with its content type: `assets/` files, named by the
 *   hash of their content, may be cached for good; everything else is read again each time.
 * - Any other `GET` or `HEAD` whose last segment has no dot is a page of the app (`/designs`,
 *   `/designs/HX-001/reconcile`, `/designs/HX-001/cut-list/print`, and `/dev/ui`, `/dev/viewer`):
 *   it is answered with the entry page, and the client's router (`apps/web/src/pages.ts`) shows the
 *   page, or says there is none. The server does not repeat the client's route table.
 * - A missing file (a path whose last segment has a dot) is a plain 404, so a script tag never
 *   receives the entry page in place of a script.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

/** The entry page of a Vite build. */
export const entryFileName = 'index.html';

/** Whether a folder holds a build this server can serve: it has the entry page. */
export const isWebAppBuild = (folder: string): boolean =>
  path.isAbsolute(folder) && existsSync(path.join(folder, entryFileName));

const isApiPath = (requestPath: string) => requestPath === '/api' || requestPath.startsWith('/api/');

/** A page of the app, not a file: the last segment of the path has no dot. */
const isPagePath = (requestPath: string) => !(requestPath.split('/').at(-1) ?? '').includes('.');

/**
 * Registers the built app on `app`. Call it after the API routes and before nothing else: it
 * handles only what they do not. `folder` is absolute and holds `index.html` (`isWebAppBuild`).
 */
export function registerWebApp(app: Hono, folder: string): void {
  if (!isWebAppBuild(folder)) throw new Error(`${folder} is not a build of the web app: no ${entryFileName}`);
  const files = serveStatic({
    root: folder,
    onFound: (filePath, c) => {
      const inAssets = path.relative(path.join(folder, 'assets'), filePath);
      c.header(
        'Cache-Control',
        inAssets.startsWith('..') || path.isAbsolute(inAssets)
          ? 'no-cache'
          : 'public, max-age=31536000, immutable',
      );
    },
  });
  app.on(['GET', 'HEAD'], '*', async (c, next) => {
    if (isApiPath(c.req.path)) return next();
    return files(c, next);
  });
  app.on(['GET', 'HEAD'], '*', (c, next) => {
    if (isApiPath(c.req.path) || !isPagePath(c.req.path)) return next();
    // Read on each request, so a new build is served without a restart. It is small.
    const html = readFileSync(path.join(folder, entryFileName), 'utf8');
    c.header('Cache-Control', 'no-cache');
    return c.html(c.req.method === 'HEAD' ? '' : html);
  });
}
