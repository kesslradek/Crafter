// The client's one way to reach the server. Every response is parsed with Zod here, at the
// boundary; nothing past this file sees unparsed data. Expected failures are typed results.
import { apiFailureSchema, type ApiFailure, type ApiFailureReason } from '@crafter/schema/api';
import type { z } from 'zod';

export type ClientFailureReason =
  | ApiFailureReason
  /** No answer at all: the server is not running, or the development proxy cannot reach it. */
  | 'unreachable'
  /** An answer that is not what the API promises: a bug on one side. */
  | 'unexpected-response';

export type ApiFailureResult = {
  readonly ok: false;
  readonly reason: ClientFailureReason;
  readonly message: string;
  /**
   * The API's whole failure when the server sent one: `issues`, `bridgeReason`, `stampReason`,
   * `duplicates` and the rest, for a screen that says what to do next. Absent for `unreachable`
   * and `unexpected-response`.
   */
  readonly detail?: ApiFailure;
};

export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiFailureResult;

const unreachable = {
  ok: false,
  reason: 'unreachable',
  message: 'The Crafter server does not answer. Start it (see apps/server/README.md) and reload the page.',
} as const;

const unexpected = (url: string, detail: string): ApiResult<never> => ({
  ok: false,
  reason: 'unexpected-response',
  message: `The answer from ${url} is not what the API promises (${detail}). This is a bug.`,
});

async function request(
  url: string,
  accept: string,
  post?: { readonly body: string },
): Promise<Response | null> {
  try {
    return await fetch(
      url,
      post === undefined
        ? { headers: { Accept: accept } }
        : {
            method: 'POST',
            headers: { Accept: accept, 'Content-Type': 'application/json' },
            body: post.body,
          },
    );
  } catch {
    return null;
  }
}

/** A failed response: the API's own typed failure, or a sign the server is not there. */
async function failureOf(url: string, response: Response): Promise<ApiResult<never>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // The development proxy answers 5xx with no JSON when the server is down.
    return response.status >= 500 ? unreachable : unexpected(url, `status ${response.status}`);
  }
  const failure = apiFailureSchema.safeParse(body);
  if (!failure.success) return unexpected(url, `status ${response.status}`);
  return { ok: false, reason: failure.data.reason, message: failure.data.message, detail: failure.data };
}

export async function getJson<T>(url: string, schema: z.ZodType<T>): Promise<ApiResult<T>> {
  return parsedAnswer(url, await request(url, 'application/json'), schema);
}

/** `POST /api/commands/<name>` with a JSON body (guidelines 8, rule 2); the answer parsed with `schema`. */
export async function postCommand<T>(
  name: string,
  body: unknown,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const url = `/api/commands/${name}`;
  const response = await request(url, 'application/json', { body: JSON.stringify(body) });
  return parsedAnswer(url, response, schema);
}

async function parsedAnswer<T>(
  url: string,
  response: Response | null,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  if (response === null) return unreachable;
  if (!response.ok) return failureOf(url, response);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return unexpected(url, 'not JSON');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return unexpected(url, parsed.error.issues.length === 1 ? '1 issue' : 'several issues');
  return { ok: true, value: parsed.data };
}

export async function getBytes(url: string, mediaType: string): Promise<ApiResult<ArrayBuffer>> {
  const response = await request(url, mediaType);
  if (response === null) return unreachable;
  if (!response.ok) return failureOf(url, response);
  const type = response.headers.get('content-type');
  if (type !== mediaType) return unexpected(url, `content type ${type ?? 'missing'}`);
  return { ok: true, value: await response.arrayBuffer() };
}
