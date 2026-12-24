/**
 * Expected-result files: what `import` must report for a fixture model, kept beside the model as
 * `<model>.expected.json`. Shared by the tests that import fixtures and compare.
 *
 * A file holds `fixture` (the model's file name), `note`, `outcome`, and, for an import that
 * works, the projection `project` makes of `geometry.json`. Numbers are compared within a
 * tolerance; the string `'*'` matches anything.
 */
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { ImportOutcome, Measures, Part } from '../index.ts';

/** What an expected-result file compares, for one measured solid. */
function measured(measures: Measures | null) {
  return {
    finishedSizeMm: measures?.finishedSize?.sizesMm ?? null,
    boxMinMm: measures?.axisAlignedBox.minMm ?? null,
    boxMaxMm: measures?.axisAlignedBox.maxMm ?? null,
    volumeMm3: measures?.volumeMm3 ?? null,
  };
}

/** The import outcome in the shape of an expected-result file. */
export function project(outcome: ImportOutcome): unknown {
  if (!outcome.ok) {
    return outcome.reason === 'duplicate-ids'
      ? { outcome: outcome.reason, duplicates: outcome.duplicates }
      : { outcome: outcome.reason };
  }
  const g = outcome.geometry;
  return {
    outcome: 'ok',
    parts: g.parts.map((p: Part) => ({
      crafterId: p.crafterId,
      objectName: p.objectName,
      typeId: p.typeId,
      ...measured(p.measures),
      problems: p.problems,
    })),
    unlinkedSolids: g.unlinkedSolids.map((u) => ({
      objectName: u.objectName,
      typeId: u.typeId,
      ...measured(u.measures),
    })),
    helperCount: g.helperCount,
    unsupportedObjects: g.unsupportedObjects,
    conventionFindings: g.conventionFindings,
    parameterAliases: g.parameters.map((p) => p.alias),
  };
}

const lengthToleranceMm = 0.001;
const volumeToleranceMm3 = 0.01;

/**
 * Differences between an actual and an expected value, by path. Objects must have the same keys,
 * arrays the same length and order; numbers agree within a tolerance; `'*'` matches anything.
 */
export function differences(actual: unknown, expected: unknown, at = '$'): string[] {
  if (expected === '*') return [];
  if (typeof expected === 'number') {
    const tolerance = at.endsWith('volumeMm3') ? volumeToleranceMm3 : lengthToleranceMm;
    return typeof actual === 'number' && Math.abs(actual - expected) <= tolerance
      ? []
      : [`${at}: ${JSON.stringify(actual)}, expected ${String(expected)}`];
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      return [`${at}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`];
    }
    return expected.flatMap((item: unknown, i) => differences(actual[i], item, `${at}[${String(i)}]`));
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
      return [`${at}: ${JSON.stringify(actual)}, expected an object`];
    }
    const actualRecord = actual as Record<string, unknown>;
    const expectedRecord = expected as Record<string, unknown>;
    const keys = new Set([...Object.keys(actualRecord), ...Object.keys(expectedRecord)]);
    return [...keys]
      .sort()
      .flatMap((key) =>
        key in expectedRecord && key in actualRecord
          ? differences(actualRecord[key], expectedRecord[key], `${at}.${key}`)
          : [`${at}.${key}: ${key in actualRecord ? 'not expected' : 'missing'}`],
      );
  }
  return actual === expected
    ? []
    : [`${at}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`];
}

const expectedFileSchema = z.looseObject({ fixture: z.string(), note: z.string(), outcome: z.string() });

/**
 * The expected-result file beside a fixture model (`<model>.expected.json`): the file name it says
 * it describes, and its content without the explanatory fields `fixture` and `note`.
 */
export async function expectedFor(
  modelPath: string,
): Promise<{ fixture: string; outcome: string; body: Record<string, unknown> }> {
  const file = modelPath.replace(/\.FCStd$/, '.expected.json');
  const parsed = expectedFileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  const body: Record<string, unknown> = { ...parsed };
  delete body['fixture'];
  delete body['note'];
  return { fixture: parsed.fixture, outcome: parsed.outcome, body };
}
