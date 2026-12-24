import { defineConfig } from 'vitest/config';

/** One Vitest project per workspace, so a failure names the package it is in. */
const project = (dir: string, name: string) => ({
  test: { name, root: dir, include: ['src/**/*.test.{ts,tsx}'], environment: 'node' as const },
});

export default defineConfig({
  test: {
    projects: [
      project('packages/schema', 'schema'),
      project('packages/domain', 'domain'),
      project('packages/bridge', 'bridge'),
      project('packages/ui', 'ui'),
      project('apps/server', 'server'),
      project('apps/web', 'web'),
    ],
  },
});
