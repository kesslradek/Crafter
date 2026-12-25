// The built web app served beside the API (`web-app.ts`, `pnpm start`), through `app.request()`
// against a tiny stand-in for Vite's build in a temporary folder: the files with their content
// types, every page of the app answered with the entry page on a reload or a direct visit, and
// `/api/...` left to the API, an unknown one a typed 404.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { apiFailureSchema, healthSchema } from '@crafter/schema/api';
import { afterAll, describe, expect, test } from 'vitest';
import { readConfig } from './config.ts';
import { removeTempFolders, startApp, tempFolder, type RunningApp } from './test-support.ts';
import { isWebAppBuild } from './web-app.ts';

const entry =
  '<!doctype html><html><head><title>Crafter</title></head><body><div id="root"></div></body></html>';

function builtFolder(): string {
  const folder = tempFolder('crafter-web-build-');
  mkdirSync(path.join(folder, 'assets'));
  writeFileSync(path.join(folder, 'index.html'), entry);
  writeFileSync(path.join(folder, 'assets', 'index-Ab12Cd.js'), 'console.log(1);');
  writeFileSync(path.join(folder, 'assets', 'index-Ab12Cd.css'), 'body{}');
  writeFileSync(
    path.join(folder, 'assets', 'IBMPlexSans-Regular-Ef34.woff2'),
    new Uint8Array([0x77, 0x4f, 0x46, 0x32]),
  );
  writeFileSync(path.join(folder, 'outside.txt'), 'not in assets');
  return folder;
}

const running: RunningApp[] = [];
afterAll(() => {
  for (const app of running) app.close();
  removeTempFolders();
});

async function served(): Promise<RunningApp> {
  const app = await startApp(path.join(tempFolder(), 'library'), { webAppFolder: builtFolder() });
  running.push(app);
  return app;
}

describe('the built web app beside the API', () => {
  test('every page of the app, opened directly or reloaded, is the entry page', async () => {
    const { app } = await served();
    for (const page of [
      '/',
      '/designs',
      '/designs/',
      '/designs/new',
      '/designs/HX-001',
      '/designs/HX-001/reconcile',
      '/designs/HX-001/cut-list',
      '/designs/HX-001/cut-list/print',
      '/designs/HX-001?part=P-002',
      // The client's own "no page here", and its test pages: the client decides.
      '/nowhere',
      '/dev/ui',
      '/dev/viewer',
    ]) {
      const response = await app.request(page);
      expect(response.status, page).toBe(200);
      expect(response.headers.get('Content-Type'), page).toMatch(/^text\/html/);
      expect(response.headers.get('Cache-Control'), page).toBe('no-cache');
      expect(await response.text(), page).toBe(entry);
    }
    const head = await app.request('/designs/HX-001', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('Content-Type')).toMatch(/^text\/html/);
  });

  test('the build’s files with their content types; hashed assets cached for good', async () => {
    const { app } = await served();
    const cases: [string, RegExp][] = [
      ['/assets/index-Ab12Cd.js', /^text\/javascript/],
      ['/assets/index-Ab12Cd.css', /^text\/css/],
      ['/assets/IBMPlexSans-Regular-Ef34.woff2', /^font\/woff2$/],
      ['/outside.txt', /^text\/plain/],
    ];
    for (const [file, type] of cases) {
      const response = await app.request(file);
      expect(response.status, file).toBe(200);
      expect(response.headers.get('Content-Type'), file).toMatch(type);
    }
    expect((await app.request('/assets/index-Ab12Cd.js')).headers.get('Cache-Control')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect((await app.request('/outside.txt')).headers.get('Cache-Control')).toBe('no-cache');
    expect(await (await app.request('/assets/index-Ab12Cd.js')).text()).toBe('console.log(1);');
  });

  test('a missing file is a 404, never the entry page; nothing outside the build is reached', async () => {
    const { app } = await served();
    for (const file of [
      '/assets/gone-123.js',
      '/favicon.ico',
      '/assets/../../package.json',
      '/%2e%2e/package.json',
    ]) {
      const response = await app.request(file);
      expect(response.status, file).toBe(404);
      expect(await response.text(), file).not.toContain('<div id="root">');
    }
  });

  test('/api is the API only: its routes answer, an unknown one is the typed 404', async () => {
    const { app } = await served();
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(healthSchema.parse(await health.json()).ok).toBe(true);
    for (const unknown of ['/api', '/api/nope', '/api/designs/HX-001/nothing', '/api/dev/ui']) {
      const response = await app.request(unknown);
      expect(response.status, unknown).toBe(404);
      expect(response.headers.get('Content-Type'), unknown).toMatch(/^application\/json/);
      expect(apiFailureSchema.parse(await response.json()).reason, unknown).toBe('not-found');
    }
    // A command is still a command, and a page is never answered to a POST.
    expect((await app.request('/api/commands/nothing', { method: 'POST' })).status).toBe(404);
    expect((await app.request('/designs', { method: 'POST' })).status).toBe(404);
  });

  test('without a build the server is the API only, as in development', async () => {
    const app = await startApp(path.join(tempFolder(), 'library'));
    running.push(app);
    expect((await app.app.request('/designs')).status).toBe(404);
    expect((await app.app.request('/api/health')).status).toBe(200);
  });

  test('CRAFTER_WEB_APP_FOLDER must name a build: absolute, with index.html', () => {
    const folder = builtFolder();
    expect(isWebAppBuild(folder)).toBe(true);
    expect(readConfig({ CRAFTER_WEB_APP_FOLDER: folder })).toMatchObject({
      ok: true,
      config: { webAppFolder: folder },
    });
    for (const wrong of [tempFolder('crafter-web-empty-'), 'apps/web/dist']) {
      const result = readConfig({ CRAFTER_WEB_APP_FOLDER: wrong });
      expect(result.ok, wrong).toBe(false);
      if (!result.ok) expect(result.message).toContain('CRAFTER_WEB_APP_FOLDER');
    }
  });
});
