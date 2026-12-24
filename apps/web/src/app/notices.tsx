// Failures as the screens show them: a danger notice that says what happened and what to do
// next, never a blank page and never a raw error (guidelines 10.3).
import { Notice, type ButtonProps } from '@crafter/ui';
import type { ClientFailureReason } from '../api/client.ts';
import type { CommandFailure } from '../api/command.ts';

/** A read that failed: what was being read, and the API's sentence. */
export function ReadFailure({
  what,
  failure,
  action,
}: {
  what: string;
  failure: { reason: ClientFailureReason; message: string };
  action?: ButtonProps;
}) {
  const badge =
    failure.reason === 'unreachable'
      ? 'No server'
      : failure.reason === 'design-not-found' || failure.reason === 'part-not-found'
        ? 'Not found'
        : 'Read failed';
  return (
    <Notice
      tone="danger"
      badge={badge}
      title={`Crafter could not read ${what}`}
      {...(action === undefined ? {} : { actions: [action] as const })}
    >
      {failure.message}
    </Notice>
  );
}

/** Whether a refused import stopped on duplicated IDs, which the reconcile screen settles. */
export const isImportStop = (failure: CommandFailure): boolean =>
  failure.reason === 'import-failed' && failure.bridgeReason === 'duplicate-ids';

/** An import that was refused, failed in FreeCAD or stopped on duplicated IDs. */
export function importFailureNotice(failure: CommandFailure): {
  badge: string;
  title: string;
  message: string;
} {
  if (isImportStop(failure)) {
    const ids = failure.duplicates?.map((d) => d.crafterId).join(', ') ?? '';
    return {
      badge: 'Import stopped',
      title:
        ids === ''
          ? 'The import stopped on IDs used twice'
          : `The import stopped: ${ids} is on several objects`,
      message: `${failure.message} Open the reconcile screen to choose which object keeps each ID.`,
    };
  }
  if (failure.reason === 'import-failed')
    return { badge: 'Import failed', title: 'FreeCAD could not import the model', message: failure.message };
  if (failure.reason === 'unsupported-parameter') {
    return {
      badge: 'Import failed',
      title:
        failure.parameterName === undefined
          ? 'A parameter has a unit Crafter cannot use'
          : `The parameter ${failure.parameterName} has a unit Crafter cannot use`,
      message: failure.message,
    };
  }
  if (failure.reason === 'design-busy' || failure.reason === 'import-running') {
    return {
      badge: 'Import failed',
      title: 'The model is busy',
      message: `${failure.message} Wait for it to finish, then import again.`,
    };
  }
  return { badge: 'Import failed', title: 'The import did not run', message: failure.message };
}
