import { expect, test } from 'vitest';
import { workspaceName } from './index.ts';

test('the workspace is wired into the test runner', () => {
  expect(workspaceName).toBe('@crafter/domain');
});
