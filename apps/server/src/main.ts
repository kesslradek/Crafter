/**
 * Starts the Crafter server: `node apps/server/src/main.ts` (Node runs the TypeScript directly).
 *
 * Today it serves a temporary library made at start and deleted at stop; there is no real library
 * yet. It listens on 127.0.0.1 only. Settings are in README.md.
 */
import { createBridge, defaultExpectedMajorMinor, resolveFreecadcmdPath } from '@crafter/bridge';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { createFixtureImports } from './fixture-import.ts';
import { createTempLibrary } from './temp-library.ts';

const configResult = readConfig(process.env);
if (!configResult.ok) {
  console.error(configResult.message);
  process.exit(1);
}
const { config } = configResult;

const temp = createTempLibrary();
const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(),
  expectedMajorMinor: defaultExpectedMajorMinor,
});
const devFixtures = config.devRoutes
  ? createFixtureImports({
      libraryFolder: temp.library.folderPath,
      importModel: (input) => bridge.importModel(input),
    })
  : null;

const app = createApp({ library: temp.library, freecadMajorMinor: defaultExpectedMajorMinor, devFixtures });

const server = serve({ fetch: app.fetch, hostname: config.hostname, port: config.port }, (info) => {
  console.log(
    `Crafter server on http://${info.address}:${info.port}; development routes ${config.devRoutes ? 'on' : 'off'}; temporary library ${temp.library.folderPath}`,
  );
});

server.on('error', (error: NodeJS.ErrnoException) => {
  temp.dispose();
  if (error.code === 'EADDRINUSE') {
    console.error(
      `Port ${config.port} on ${config.hostname} is already in use by another program. Stop that program, or set CRAFTER_SERVER_PORT to a free port.`,
    );
  } else {
    console.error(`The server cannot listen on ${config.hostname}:${config.port}: ${error.message}`);
  }
  process.exit(1);
});

let stopping = false;
async function stop(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: stopping; waiting for any FreeCAD job to end, then removing the temporary library`);
  server.close();
  await devFixtures?.settle();
  temp.dispose();
  process.exit(0);
}
process.on('SIGINT', (signal) => void stop(signal));
// However the process ends, the temporary library goes with it.
process.on('exit', () => {
  temp.dispose();
});
process.on('SIGTERM', (signal) => void stop(signal));
