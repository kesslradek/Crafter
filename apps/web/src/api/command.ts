// Commands: `POST /api/commands/<name>` (guidelines 8, rule 2). Like `client.ts` for reads, every
// answer is parsed with Zod here; a refusal comes back whole, with the fields a screen needs to
// say what happened (the rough-size conflicts, the issues, the bridge's own reason).
import { apiFailureSchema, type ApiFailure } from '@crafter/schema/api';
import type { z } from 'zod';
import type { ClientFailureReason } from './client.ts';

/** A refusal as the screens show it: the API's own failure, or one of the client's two. */
export type CommandFailure = Omit<ApiFailure, 'ok' | 'reason'> & { readonly reason: ClientFailureReason };

export type CommandResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: CommandFailure };

const unreachable: CommandResult<never> = {
  ok: false,
  failure: {
    reason: 'unreachable',
    message: 'The Crafter server does not answer. Start it (see apps/server/README.md) and try again.',
  },
};

const unexpected = (name: string, detail: string): CommandResult<never> => ({
  ok: false,
  failure: {
    reason: 'unexpected-response',
    message: `The answer to ${name} is not what the API promises (${detail}). This is a bug.`,
  },
});

export const commandUrl = (name: string) => `/api/commands/${name}`;

async function send(name: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(commandUrl(name), { method: 'POST', ...init });
  } catch {
    return null;
  }
}

async function parse<T>(
  name: string,
  response: Response | null,
  schema: z.ZodType<T>,
): Promise<CommandResult<T>> {
  if (response === null) return unreachable;
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // The development proxy answers 5xx with no JSON when the server is down.
    return response.status >= 500 ? unreachable : unexpected(name, `status ${response.status}`);
  }
  if (!response.ok) {
    const failure = apiFailureSchema.safeParse(body);
    if (!failure.success) return unexpected(name, `status ${response.status}`);
    return { ok: false, failure: failure.data };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return unexpected(name, parsed.error.issues.length === 1 ? '1 issue' : 'several issues');
  return { ok: true, value: parsed.data };
}

/** A command with a JSON body. */
export async function postCommand<T>(
  name: string,
  body: unknown,
  schema: z.ZodType<T>,
): Promise<CommandResult<T>> {
  const response = await send(name, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  return parse(name, response, schema);
}

/** A command that carries a file (`attachModel`): `multipart/form-data`, the browser sets the boundary. */
export async function postForm<T>(
  name: string,
  form: FormData,
  schema: z.ZodType<T>,
): Promise<CommandResult<T>> {
  const response = await send(name, { headers: { Accept: 'application/json' }, body: form });
  return parse(name, response, schema);
}
