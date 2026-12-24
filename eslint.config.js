// Lint rules for the whole repository. The rules that matter here are the ones
// docs/guidelines.md asks for: sections 8, 9 and 10.2.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const appImports = {
  group: ['@crafter/server', '@crafter/server/*', '@crafter/web', '@crafter/web/*', '**/apps/*'],
  message: 'Nothing imports from an app (guidelines section 9).',
};

/** Builds a no-restricted-imports rule from pattern groups. */
const restrict = (...patterns) => ['error', { patterns }];

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/coverage/',
    '**/derived/',
    '.claude/',
    // Snapshots and reference material, never edited by hand.
    'packages/ui/design-system/',
    'fixtures/',
    'spikes/',
    // Deliberate violations, linted by eslint.config.test.ts against this file.
    '**/.lint-probes/',
  ]),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Guidelines 10.2: no `any`, no non-null `!`, exhaustive `switch` on every union.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      // Numbers in messages are normal here: "28 parts", "473.4 mm".
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  // React: the rules of hooks, and the mistakes the React compiler would reject.
  {
    files: ['packages/ui/**/*.{ts,tsx}', 'apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    rules: {
      // A missing dependency is a stale value on screen, so it fails the build like any other error.
      'react-hooks/exhaustive-deps': 'error',
    },
  },

  // Tests may assert that a value is present.
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },

  // Guidelines section 9: dependencies point one way.
  {
    files: ['packages/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': restrict(appImports) },
  },
  {
    files: ['packages/schema/**/*.ts'],
    rules: {
      'no-restricted-imports': restrict(appImports, {
        group: ['@crafter/*'],
        message: 'schema is the bottom of the dependency order and imports no other workspace.',
      }),
    },
  },
  {
    // Guidelines section 8, rule 3: pure functions over plain data.
    files: ['packages/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': restrict(
        appImports,
        {
          group: ['@crafter/bridge', '@crafter/bridge/*', '@crafter/ui', '@crafter/ui/*'],
          message: 'domain uses only schema types (guidelines section 9).',
        },
        {
          group: [
            'better-sqlite3',
            'drizzle-orm',
            'drizzle-orm/*',
            'hono',
            'hono/*',
            'react',
            'react-dom',
            'node:*',
          ],
          message:
            'domain does not import the database, the server, React or Node APIs (guidelines section 8, rule 3).',
        },
      ),
    },
  },
  {
    // Guidelines section 8, rule 1: the client talks only to the API. Generator scripts
    // and tests are not client code; they read the design-system snapshot from disk.
    files: ['packages/ui/**/*.{ts,tsx}', 'apps/web/src/**/*.{ts,tsx}'],
    ignores: ['packages/ui/scripts/**', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrict(appImports, {
        group: [
          'better-sqlite3',
          'drizzle-orm',
          'drizzle-orm/*',
          '@crafter/bridge',
          '@crafter/bridge/*',
          'node:*',
        ],
        message:
          'The client reads no file and no database; it talks to the API (guidelines section 8, rule 1).',
      }),
      // The root of @crafter/schema opens the database. The browser may take its types,
      // and its closed sets from the subpath that loads nothing else.
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@crafter/schema',
              allowTypeImports: true,
              message:
                "In client code use `import type` from '@crafter/schema', or import values from '@crafter/schema/closed-sets'.",
            },
          ],
        },
      ],
    },
  },

  // Plain JavaScript config files have no type information.
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
