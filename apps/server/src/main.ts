/**
 * Starts the Crafter server: `node apps/server/src/main.ts` (Node runs the TypeScript directly).
 *
 * It opens the library named by `CRAFTER_LIBRARY` or `crafter.local.json` (roadmap V1, D4),
 * creating it on first use, and refuses to start without one. `CRAFTER_TEMP_LIBRARY=1` uses a
 * throwaway library instead. It listens on 127.0.0.1 only. Settings are in README.md.
 */
import {
  createBridge,
  defaultExpectedMajorMinor,
  resolveFreecadcmdPath,
  type StampInput,
} from '@crafter/bridge';
import type { Library } from '@crafter/schema';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { addDemoDesigns, describeDemoOutcome } from './demo-designs.ts';
import { createFixtureImports } from './fixture-import.ts';
import { createModelImports } from './model-import.ts';
import { resolveLibraryLocation } from './library-location.ts';
import { startNightlyBackups, type NightlyBackups } from './nightly-backup.ts';
import { readLibrarySettings, startLibrary } from './start-library.ts';
import { createTempLibrary, type TempLibrary } from './temp-library.ts';

function refuse(message: string): never {
  console.error(`Crafter cannot start. ${message}`);
  process.exit(1);
}

const configResult = readConfig(process.env);
if (!configResult.ok) refuse(configResult.message);
const { config } = configResult;

const locationResult = resolveLibraryLocation({ env: process.env });
if (!locationResult.ok) refuse(locationResult.message);
const { location } = locationResult;

/** Temporary libraries made by this process, removed however it ends. */
const temporaries: TempLibrary[] = [];
const disposeTemporaries = () => {
  for (const temp of temporaries) temp.dispose();
};

let library: Library;
let libraryNote: string;
if (location.kind === 'temporary') {
  const temp = createTempLibrary();
  temporaries.push(temp);
  library = temp.library;
  libraryNote = `temporary library ${library.folderPath}, deleted at stop; model files may be stamped`;
} else {
  const started = await startLibrary(location.folderPath);
  if (!started.ok) refuse(started.message);
  library = started.library;
  libraryNote = `library ${library.folderPath} (from ${location.source})${started.created ? ', created now' : ''}${
    started.backupPath === null
      ? ''
      : `, ${started.migrationsApplied} migration(s) applied after a backup to ${started.backupPath}`
  }`;
}

const settings = readLibrarySettings(library.folderPath);
const closeLibrary = () => {
  // A temporary library is closed by its dispose.
  if (location.kind === 'folder' && library.sqlite.open) library.close();
};
if (!settings.ok) {
  closeLibrary();
  disposeTemporaries();
  refuse(settings.message);
}
const expectedMajorMinor = settings.settings.expectedMajorMinor ?? defaultExpectedMajorMinor;
const bridge = createBridge({
  freecadcmdPath: resolveFreecadcmdPath(settings.settings.freecadCommandPath ?? undefined),
  expectedMajorMinor,
});

// The development routes import committed fixtures into a temporary library of their own, never
// into the library above.
const devFixtures = config.devRoutes
  ? (() => {
      const devLibrary = createTempLibrary('crafter-server-dev-');
      temporaries.push(devLibrary);
      return createFixtureImports({
        libraryFolder: devLibrary.library.folderPath,
        importModel: (input) => bridge.importModel(input),
      });
    })()
  : null;

const backups: NightlyBackups | null = location.kind === 'folder' ? startNightlyBackups({ library }) : null;

const modelImports = createModelImports({ library, importModel: (input) => bridge.importModel(input) });
// Until the owner has checked a stamped file in FreeCAD's interface (roadmap V1.4), the server
// writes model files only in a temporary library, which holds copies. To lift that, pass the
// bridge's stamp for every library here.
const stampModel = location.kind === 'temporary' ? (input: StampInput) => bridge.stampModel(input) : null;
const app = createApp({
  library,
  freecadMajorMinor: expectedMajorMinor,
  devFixtures,
  modelImports,
  stampModel,
  webAppFolder: config.webAppFolder,
});

/** The demo designs being added, if any; the stop waits for it. Never rejects. */
let addingDemoDesigns: Promise<void> = Promise.resolve();

const server = serve({ fetch: app.fetch, hostname: config.hostname, port: config.port }, (info) => {
  console.log(
    `Crafter server on http://${info.address}:${info.port}; ${libraryNote}; development routes ${config.devRoutes ? 'on' : 'off'}; ${config.webAppFolder === null ? 'API only (the web app is served by Vite in development)' : `serving the built web app from ${config.webAppFolder}`}`,
  );
  if (config.webAppFolder !== null) console.log(`Open http://${info.address}:${info.port}/ in your browser.`);
  // The reference fixtures as designs, through the product's own commands. `readConfig` allows
  // this only with CRAFTER_TEMP_LIBRARY=1; the second check keeps it out of a real library
  // whatever the configuration says.
  if (config.demoDesigns && location.kind === 'temporary') {
    console.log('Adding the demo designs from fixtures/; each runs FreeCAD once.');
    addingDemoDesigns = addDemoDesigns(app, {
      onOutcome: (outcome) => {
        console.log(describeDemoOutcome(outcome));
      },
    }).then(
      () => {
        console.log('Demo designs done.');
      },
      (error: unknown) => {
        console.error('Adding the demo designs failed. This is a bug.', error);
      },
    );
  }
});

server.on('error', (error: NodeJS.ErrnoException) => {
  closeLibrary();
  disposeTemporaries();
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
  console.log(`${signal}: stopping; waiting for any FreeCAD job and backup to end`);
  server.close();
  await addingDemoDesigns;
  await modelImports.settle();
  await devFixtures?.settle();
  await backups?.stop();
  closeLibrary();
  disposeTemporaries();
  process.exit(0);
}
process.on('SIGINT', (signal) => void stop(signal));
process.on('SIGTERM', (signal) => void stop(signal));
// However the process ends, the temporary libraries go with it.
process.on('exit', disposeTemporaries);
