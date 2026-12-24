import { expect, test } from 'vitest';
import { defaultServerPort, readConfig } from './config.ts';

test('loopback only, the default port, development routes off unless CRAFTER_DEV_ROUTES=1', () => {
  expect(readConfig({})).toEqual({
    ok: true,
    config: { hostname: '127.0.0.1', port: defaultServerPort, devRoutes: false },
  });
  expect(readConfig({ CRAFTER_SERVER_PORT: '47310', CRAFTER_DEV_ROUTES: '1' })).toEqual({
    ok: true,
    config: { hostname: '127.0.0.1', port: 47310, devRoutes: true },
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
