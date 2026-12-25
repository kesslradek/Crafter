// Failures as the screens show them: a danger notice that says what happened and what to do
// next, never a blank page and never a raw error (guidelines 10.3).
import { Notice, type ButtonProps } from '@crafter/ui';
import type { ClientFailureReason } from '../api/client.ts';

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
