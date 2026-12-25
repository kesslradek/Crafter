/**
 * What every route shares: the failure answer, the HTTP status of each failure reason, and Zod
 * validation of route input that answers a typed 400 instead of throwing.
 */
import { zValidator } from '@hono/zod-validator';
import type { ApiFailure, ApiFailureReason } from '@crafter/schema/api';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import type { Failure } from './designs.ts';

/**
 * The HTTP status of each failure reason: the status says the class, the reason the cause.
 * A `Record` over the closed set, so a new reason does not compile until it has a status.
 */
export const statusOfReason: Readonly<Record<ApiFailureReason, ContentfulStatusCode>> = {
  'invalid-request': 400,
  'not-found': 404,
  'payload-too-large': 413,
  'design-not-found': 404,
  'design-code-taken': 409,
  'design-folder-exists': 409,
  'draft-exists': 409,
  'revision-not-draft': 409,
  'not-a-freecad-model': 422,
  'import-running': 409,
  'no-model': 409,
  'import-failed': 502,
  'unsupported-parameter': 422,
  'not-imported': 409,
  'model-changed-since-import': 409,
  'import-stopped': 409,
  'not-adoptable': 409,
  'design-busy': 409,
  'stamping-disabled': 403,
  // The route answers with the stamp reason's own status (422 or 502, `statusOfStampFailure`).
  'stamp-failed': 502,
  'not-unlinked': 409,
  'part-not-found': 404,
  'not-missing': 409,
  'part-referenced': 409,
  'import-not-stopped': 409,
  'not-duplicated': 409,
  'material-not-found': 404,
  'material-name-taken': 409,
  'part-is-follower': 409,
  'no-geometry': 409,
  'grain-not-applicable': 409,
  'not-a-part-direction': 409,
  'rough-size-not-applicable': 409,
  'grain-not-determined': 409,
  'rough-smaller-than-finished': 409,
  'box-is-its-size': 409,
  'parameter-not-found': 409,
  'parameter-not-a-length': 409,
  'not-identical': 409,
  'already-grouped': 409,
  'not-grouped': 409,
  'settings-invalid': 422,
  'layer-not-found': 404,
  internal: 500,
};

export const fail = (c: Context, status: ContentfulStatusCode, body: Omit<ApiFailure, 'ok'>) =>
  c.json({ ok: false, ...body } satisfies ApiFailure, status);

/** Answers a command's or a read's expected failure with the status of its reason. */
export const answerFailure = (c: Context, result: Failure, status?: ContentfulStatusCode) => {
  const body: ApiFailure = result;
  return c.json(body, status ?? statusOfReason[result.reason]);
};

const targetWords = { param: 'path', query: 'query', json: 'body', form: 'form fields' } as const;

/** Route input that does not parse is a typed 400, never a 500. */
export const validInput = <T extends z.ZodType>(target: keyof typeof targetWords, schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      return fail(c, 400, {
        reason: 'invalid-request',
        message: `The request's ${targetWords[target]} is not valid. Check it against the API.`,
        issues: result.error.issues.map((issue) => `${issue.path.join('.') || target}: ${issue.message}`),
      });
    }
    return undefined;
  });
