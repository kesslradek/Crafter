/**
 * `pnpm start`: the application for real use, one process on one port. It builds the web app with
 * Vite's production build into `apps/web/dist`, then starts the server (`main.ts`), which serves
 * those files and the API together on 127.0.0.1 (`web-app.ts`) and prints the one address to open.
 *
 * The build runs at every start. It takes about a second, which is cheaper and more honest than
 * deciding whether a build is older than its sources: the client's sources are spread over three
 * workspaces and the design-system snapshot, and a stale check that misses one would serve an old
 * screen with no sign of it.
 *
 * The library is checked first, exactly as the server checks it (`CRAFTER_LIBRARY`, or
 * `crafter.local.json`, or `CRAFTER_TEMP_LIBRARY=1`), so a start that would be refused is refused
 * before anything is built, with the same message.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readConfig } from './config.ts';
import { repositoryRoot, resolveLibraryLocation } from './library-location.ts';

const webFolder = path.join(repositoryRoot, 'apps', 'web');
const buildFolder = path.join(webFolder, 'dist');

function refuse(message: string): never {
  console.error(`Crafter cannot start. ${message}`);
  process.exit(1);
}

const location = resolveLibraryLocation({ env: process.env });
if (!location.ok) refuse(location.message);
const config = readConfig(process.env);
if (!config.ok) refuse(config.message);

console.log('Building the web app (Vite, production build)…');
const started = performance.now();
const build = spawnSync('pnpm', ['exec', 'vite', 'build', '--logLevel', 'warn'], {
  cwd: webFolder,
  stdio: 'inherit',
});
if (build.error !== undefined || build.status !== 0) {
  refuse(
    `Building the web app failed${build.error === undefined ? ` (exit ${String(build.status)})` : `: ${build.error.message}`}; see the output above. Nothing was started.`,
  );
}
console.log(`Built in ${((performance.now() - started) / 1000).toFixed(1)} s into ${buildFolder}.`);

process.env['CRAFTER_WEB_APP_FOLDER'] = buildFolder;
await import('./main.ts');
