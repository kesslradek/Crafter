import { expect, test } from 'vitest';
import { defaultServerPort, readConfig } from './config.ts';

test('loopback only, the default port, development routes off unless CRAFTER_DEV_ROUTES=1', () => {
  expect(readConfig({})).toEqual({
    ok: true,
    config: {
      hostname: '127.0.0.1',
      port: defaultServerPort,
      devRoutes: false,
      demoDesigns: false,
      webAppFolder: null,
    },
  });
  expect(readConfig({ CRAFTER_SERVER_PORT: '47310', CRAFTER_DEV_ROUTES: '1' })).toEqual({
    ok: true,
    config: { hostname: '127.0.0.1', port: 47310, devRoutes: true, demoDesigns: false, webAppFolder: null },
  });
  expect(readConfig({ CRAFTER_DEV_ROUTES: 'true' })).toMatchObject({
    ok: true,
    config: { devRoutes: false },
  });
});

test.each(['', 'eighty', '0', '70000', '43.5'])(
  'CRAFTER_SERVER_PORT=%j is refused with a message',
  (port) => {
    const result = readConfig({ CRAFTER_SERVER_PORT: port });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('CRAFTER_SERVER_PORT');
  },
);

test('CRAFTER_DEMO_DESIGNS=1 is accepted only together with a temporary library', () => {
  expect(readConfig({ CRAFTER_DEMO_DESIGNS: '1', CRAFTER_TEMP_LIBRARY: '1' })).toMatchObject({
    ok: true,
    config: { demoDesigns: true },
  });
  expect(readConfig({ CRAFTER_DEMO_DESIGNS: 'yes', CRAFTER_TEMP_LIBRARY: '1' })).toMatchObject({
    ok: true,
    config: { demoDesigns: false },
  });
  for (const env of [
    { CRAFTER_DEMO_DESIGNS: '1' },
    { CRAFTER_DEMO_DESIGNS: '1', CRAFTER_LIBRARY: '/somewhere/library' },
    { CRAFTER_DEMO_DESIGNS: '1', CRAFTER_TEMP_LIBRARY: 'true' },
  ]) {
    const result = readConfig(env);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('CRAFTER_TEMP_LIBRARY=1');
  }
});
