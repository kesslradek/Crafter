import { expect, test } from 'vitest';
import { z } from 'zod';
import { createJobRunner, defaultFreecadcmdPath, resolveFreecadcmdPath } from './runner.ts';

test('freecadcmd comes from the environment, then settings, then the default path', () => {
  expect(resolveFreecadcmdPath('/settings/fc', { CRAFTER_FREECADCMD: '/env/fc' })).toBe('/env/fc');
  expect(resolveFreecadcmdPath('/settings/fc', {})).toBe('/settings/fc');
  expect(resolveFreecadcmdPath(undefined, {})).toBe(defaultFreecadcmdPath);
  expect(resolveFreecadcmdPath('', { CRAFTER_FREECADCMD: '' })).toBe(defaultFreecadcmdPath);
});

test('a missing freecadcmd is a typed failure, not an exception', async () => {
  const runner = createJobRunner({ freecadcmdPath: '/nonexistent/FreeCAD.app/freecadcmd' });
  const outcome = await runner.run({
    script: 'testing/crafter_test_echo.py',
    input: {},
    valueSchema: z.unknown(),
  });
  expect(outcome).toMatchObject({
    ok: false,
    reason: 'freecad-not-found',
    path: '/nonexistent/FreeCAD.app/freecadcmd',
    diagnostics: { pid: null },
  });
});
