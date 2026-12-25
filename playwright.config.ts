// Browser tests (roadmap P0.8). They run on the Google Chrome installed on this machine, headless;
// no browser is downloaded. The config starts the Crafter server (development routes on, a
// temporary library) and Vite on fixed loopback ports, and stops both afterwards. A busy port
// fails the run with a message; nothing that this run did not start is ever stopped. Run with
// `pnpm test:e2e`.
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { defineConfig } from '@playwright/test';

/** Not Vite's defaults (5173, 4173) and not the server's (4310), so a running development pair does not collide. */
const serverPort = 47310;
const webPort = 47311;

/** Where Playwright's `chrome` channel looks for Google Chrome. */
const chromePaths: Partial<Record<NodeJS.Platform, string>> = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/opt/google/chrome/chrome',
};
const chromePath = chromePaths[process.platform];
if (chromePath === undefined || !existsSync(chromePath)) {
  throw new Error(
    `The browser tests need Google Chrome, installed at ${chromePath ?? '(no known path on this system)'}. ` +
      'Install Google Chrome; the tests do not download a browser. To run without them, set CRAFTER_SKIP_E2E=1.',
  );
}

/** True when something already listens on the port at 127.0.0.1. Binds and lets go at once. */
const portBusy = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => {
      resolve(true);
    });
    probe.listen(port, '127.0.0.1', () => {
      probe.close(() => {
        resolve(false);
      });
    });
  });

// Playwright's own check sees only an HTTP server, and its message suggests reusing it. Neither
// is wanted: the run needs its own server with development routes on, and it stops nothing.
// Workers load this file again while the servers run, so only the main process checks.
const isWorker = process.env['TEST_WORKER_INDEX'] !== undefined;
const busy: number[] = [];
if (!isWorker) for (const port of [serverPort, webPort]) if (await portBusy(port)) busy.push(port);
if (busy.length > 0) {
  throw new Error(
    `The browser tests need ${busy.length === 1 ? 'port' : 'ports'} ${busy.join(' and ')} on 127.0.0.1, and another program is using ` +
      `${busy.length === 1 ? 'it' : 'them'}. Stop that program and run the tests again; the tests do not stop it for you.`,
  );
}

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  // One worker: the server runs one FreeCAD import, shared by every test.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  // The whole slice (e2e/slice.spec.ts) starts from an empty library, so it runs first, as its
  // own project; every other file depends on it. `--no-deps` runs a file without it.
  projects: [
    { name: 'slice', testMatch: 'slice.spec.ts' },
    { name: 'chrome', testIgnore: 'slice.spec.ts', dependencies: ['slice'] },
  ],
  webServer: [
    {
      // `pnpm start`'s own entry: it builds the web app (about a second) and the server serves
      // that build beside the API, so `e2e/built-app.spec.ts` opens the app as it runs for real,
      // on this port alone. Every other test goes through Vite below, which proxies `/api` here.
      command: 'node apps/server/src/start.ts',
      url: `http://127.0.0.1:${serverPort}/api/health`,
      // A throwaway library: browser tests never open a real one (guidelines 10.7).
      env: { CRAFTER_SERVER_PORT: String(serverPort), CRAFTER_DEV_ROUTES: '1', CRAFTER_TEMP_LIBRARY: '1' },
      reuseExistingServer: false,
      // SIGTERM lets the server wait for FreeCAD and remove its temporary library.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
      stdout: 'pipe',
      timeout: 30_000,
    },
    {
      command: 'pnpm exec vite',
      cwd: 'apps/web',
      url: `http://127.0.0.1:${webPort}/`,
      env: { CRAFTER_SERVER_PORT: String(serverPort), CRAFTER_WEB_PORT: String(webPort) },
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      timeout: 30_000,
    },
  ],
});
