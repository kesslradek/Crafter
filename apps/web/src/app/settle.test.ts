import type { Reconciliation } from '@crafter/schema/api';
import { expect, test } from 'vitest';
import { planPartCount, settleSummary } from './settle.ts';

const reconciled = (
  counts: Partial<Extract<Reconciliation, { status: 'reconciled' }>['counts']>,
): Reconciliation => ({
  status: 'reconciled',
  counts: {
    unchanged: 0,
    shapeChanged: 0,
    moved: 0,
    toAdopt: 0,
    unlinked: 0,
    missing: 0,
    identicalGroups: 0,
    ...counts,
  },
  unchanged: [],
  shapeChanged: [],
  moved: [],
  toAdopt: [],
  unlinked: [],
  missing: [],
  identicalGroups: [],
});

test('what is left to settle: adoptions, unlinked solids and missing parts, not changes (D6)', () => {
  const summary = settleSummary(
    reconciled({ unchanged: 13, shapeChanged: 12, moved: 2, unlinked: 2, missing: 1 }),
  );
  expect(summary).toMatchObject({ toSettle: 3, changed: 14, unchanged: 13, isStopped: false });
  expect(
    planPartCount(reconciled({ unchanged: 13, shapeChanged: 12, moved: 2, missing: 1, toAdopt: 4 })),
  ).toBe(28);
});

test('a stopped import leaves each duplicated ID to settle, and no part count', () => {
  const stopped: Reconciliation = {
    status: 'stopped',
    duplicateIds: [{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment1001'] }],
  };
  expect(settleSummary(stopped)).toMatchObject({ toSettle: 1, duplicated: 1, isStopped: true });
  expect(planPartCount(stopped)).toBeNull();
});
