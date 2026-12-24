// `pnpm test:e2e`: the browser tests, unless CRAFTER_SKIP_E2E=1 says to skip them, loudly.
import { spawnSync } from 'node:child_process';

if (process.env['CRAFTER_SKIP_E2E'] === '1') {
  console.warn(
    '\n*** Browser tests SKIPPED: CRAFTER_SKIP_E2E=1 is set. Nothing in a browser was checked. ***\n',
  );
  process.exit(0);
}
const run = spawnSync('pnpm', ['exec', 'playwright', 'test', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(run.status ?? 1);
