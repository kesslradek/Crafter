// One wording of a failed import, wherever it is shown (roadmap V1): the shell, the new design
// page and the reconcile screen all take it from `importFailureWording`.
import { bridgeImportFailureReasons, type ApiFailure } from '@crafter/schema/api';
import { describe, expect, test } from 'vitest';
import type { CommandFailure } from '../api/command.ts';
import { importFailureNotice } from '../screens/reconcile/wording.ts';
import { importFailureWording, isImportStop } from './import-failure.ts';

const failure = (
  reason: ApiFailure['reason'],
  extra: Omit<Partial<ApiFailure>, 'ok' | 'reason'> = {},
): CommandFailure => ({ reason, message: `The server says ${reason}.`, ...extra });

describe('a failed import is worded once', () => {
  test('the reconcile screen says exactly what the shell says, except the stop it shows itself', () => {
    const failures = [
      ...bridgeImportFailureReasons.map((bridgeReason) => failure('import-failed', { bridgeReason })),
      failure('import-failed'),
      failure('unsupported-parameter', { parameterName: 'ring_area' }),
      failure('no-model'),
      failure('design-busy'),
      failure('import-running'),
      failure('internal'),
    ];
    for (const each of failures) {
      const onReconcile = importFailureNotice('HX-001', each);
      if (isImportStop(each)) expect(onReconcile).toBeNull();
      else expect(onReconcile).toEqual(importFailureWording('HX-001', each));
    }
  });

  test('a stop names the IDs and leads to the reconcile screen', () => {
    const stop = failure('import-failed', {
      bridgeReason: 'duplicate-ids',
      duplicates: [{ crafterId: 'P-001', objectNames: ['Segment1', 'Segment1001'] }],
    });
    expect(importFailureWording('HX-001', stop)).toMatchObject({
      tone: 'danger',
      badge: 'Import stopped',
      title: 'The import stopped: P-001 is on several objects',
      action: 'open-reconcile',
    });
    expect(
      importFailureWording('HX-001', failure('import-failed', { bridgeReason: 'timeout' })),
    ).toMatchObject({
      badge: 'Import failed',
      title: 'FreeCAD took too long to read the model',
      action: 'import-again',
    });
  });
});
