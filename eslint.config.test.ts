// The lint rules that guard the architecture (guidelines sections 8, 9 and 10.2), proven against
// the real configuration (roadmap V1.0; first proven by hand in P0.1). A later change to
// eslint.config.js that weakens one of them makes this test fail.
//
// How: kept probe files in a `.lint-probes/` folder inside each workspace a rule applies to. Each
// has a violations file, whose every "rejected:" comment names the rule that must report the line
// after it, and a clean file nothing may report. They are linted here with ESLint's Node API and
// the repository's own eslint.config.js, type-aware through the project service, by a
// `tsconfig.json` in each probe folder that extends the workspace's. The folder name starts with
// a dot, so the workspace's `include: ["src"]` leaves it out and `pnpm typecheck` never compiles
// the deliberate violations; eslint.config.js ignores `**/.lint-probes/`, so `pnpm lint` never
// reports them; this test lints them with `ignore: false`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, test } from 'vitest';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * What each probe must show: the rules that must report, in file order. A marker removed together
 * with its line would weaken the probe silently, so the list is written here as well.
 */
const probes: Readonly<Record<string, readonly string[]>> = {
  // Guidelines 10.2, everywhere: no `any`, no non-null `!` outside tests, exhaustive switch.
  'apps/server/src/.lint-probes/violations.ts': [
    '@typescript-eslint/no-explicit-any',
    '@typescript-eslint/no-non-null-assertion',
    '@typescript-eslint/switch-exhaustiveness-check',
    '@typescript-eslint/switch-exhaustiveness-check',
    '@typescript-eslint/switch-exhaustiveness-check',
  ],
  'apps/server/src/.lint-probes/clean.ts': [],
  // Guidelines 9: a package imports nothing from an app, by name or by path.
  'packages/bridge/src/.lint-probes/violations.ts': ['no-restricted-imports', 'no-restricted-imports'],
  'packages/bridge/src/.lint-probes/clean.ts': [],
  // Guidelines 8, rule 3: domain imports no database, no Node API, no app.
  'packages/domain/src/.lint-probes/violations.ts': [
    'no-restricted-imports',
    'no-restricted-imports',
    'no-restricted-imports',
  ],
  'packages/domain/src/.lint-probes/clean.ts': [],
  // Guidelines 8, rule 1: client code reads no file and no database; types only from the root of
  // @crafter/schema, values from its closed sets.
  'apps/web/src/.lint-probes/client-violations.ts': [
    'no-restricted-imports',
    'no-restricted-imports',
    '@typescript-eslint/no-restricted-imports',
  ],
  'apps/web/src/.lint-probes/client-clean.ts': [],
  'packages/ui/src/.lint-probes/client-violations.ts': [
    'no-restricted-imports',
    'no-restricted-imports',
    '@typescript-eslint/no-restricted-imports',
  ],
  'packages/ui/src/.lint-probes/client-clean.ts': [],
  // The rules of hooks in apps/web: no conditional hook, no missing effect dependency.
  'apps/web/src/.lint-probes/hooks-violations.tsx': [
    'react-hooks/rules-of-hooks',
    'react-hooks/exhaustive-deps',
  ],
  'apps/web/src/.lint-probes/hooks-clean.tsx': [],
};

const marker = /^\s*\/\/ rejected: (\S+)\s*$/;

/** The rule and line each "rejected:" comment of a probe names: the line after the comment. */
function markersOf(file: string): { line: number; ruleId: string; severity: number }[] {
  const lines = readFileSync(path.join(repoRoot, file), 'utf8').split('\n');
  return lines.flatMap((text, index) => {
    const ruleId = marker.exec(text)?.[1];
    // Severity 2: an error, which fails `pnpm lint`. A rule turned down to a warning is weakened.
    return ruleId === undefined ? [] : [{ line: index + 2, ruleId, severity: 2 }];
  });
}

let results: Map<string, ESLint.LintResult>;
beforeAll(async () => {
  const eslint = new ESLint({ cwd: repoRoot, ignore: false });
  const linted = await eslint.lintFiles(Object.keys(probes));
  results = new Map(linted.map((r) => [path.relative(repoRoot, r.filePath).split(path.sep).join('/'), r]));
}, 120_000);

describe('the real eslint.config.js rejects every planted violation, and only those', () => {
  test.each(Object.entries(probes))('%s', (file, rules) => {
    const markers = markersOf(file);
    expect(
      markers.map((m) => m.ruleId),
      'the markers in the file',
    ).toEqual(rules);
    const result = results.get(file);
    expect(result, 'linted').toBeDefined();
    const reported = (result?.messages ?? []).map((m) => ({
      line: m.line,
      ruleId: m.ruleId ?? `fatal: ${m.message}`,
      severity: m.severity,
    }));
    expect(reported).toEqual(markers);
  });
});

describe('the probes stay out of the normal runs', () => {
  test('pnpm lint ignores them', async () => {
    const eslint = new ESLint({ cwd: repoRoot });
    for (const file of Object.keys(probes)) {
      expect(await eslint.isPathIgnored(path.join(repoRoot, file)), file).toBe(true);
    }
  });
});
