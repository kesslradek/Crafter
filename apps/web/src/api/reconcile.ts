// The reconcile screen's commands (roadmap V1.7, guidelines 7.4, FR-61). Its read, the
// reconciliation, and the import are in `designs.ts`, shared with the shell and the model view.
// Components never fetch; these hooks do. Each mutation is also exported as plain options, so a
// test can run it against a stubbed `fetch` with a plain QueryClient, without a DOM.
import {
  adoptPartsResponseSchema,
  confirmUnlinkedSolidsResponseSchema,
  deletePartResponseSchema,
  reassignPartResponseSchema,
  resolveDuplicateIdResponseSchema,
} from '@crafter/schema/api';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { z } from 'zod';
import { postCommand, type CommandResult } from './command.ts';
import { invalidateDesign } from './designs.ts';

/** The body of each reconcile command, as `@crafter/schema/api` takes it. */
export type CommandBodies = {
  adoptParts: { designCode: string; codes: readonly string[] };
  confirmUnlinkedSolids: {
    designCode: string;
    objectNames: readonly string[];
    /** The layer of each new part, by object name (FR-31, FR-37). */
    layerCodes?: Readonly<Record<string, string>>;
  };
  reassignPart: { designCode: string; code: string; objectName: string };
  deletePart: { designCode: string; code: string };
  resolveDuplicateId: { designCode: string; crafterId: string; keepObjectName: string };
};

/**
 * One reconcile command as mutation options. A command that writes the model or the plan changes
 * what every read of the design says (the design's state, its parts, its `parts.glb`, the
 * reconciliation, the cut list), so, refused or not, every read of the design is read again.
 */
export const commandMutation = <Name extends keyof CommandBodies, T>(
  client: QueryClient,
  name: Name,
  schema: z.ZodType<T>,
) => ({
  mutationKey: ['command', name] as const,
  mutationFn: (body: CommandBodies[Name]): Promise<CommandResult<T>> => postCommand(name, body, schema),
  onSettled: async (_result: unknown, _error: unknown, body: CommandBodies[Name]) => {
    await invalidateDesign(client, body.designCode);
  },
});

/** `adoptParts`: parts found with IDs the plan does not know. Writes the plan only. */
export function useAdoptParts() {
  const client = useQueryClient();
  return useMutation(commandMutation(client, 'adoptParts', adoptPartsResponseSchema));
}

/** `confirmUnlinkedSolids`: the solids get the next codes in this order (D10). Writes the model. */
export function useConfirmUnlinkedSolids() {
  const client = useQueryClient();
  return useMutation(commandMutation(client, 'confirmUnlinkedSolids', confirmUnlinkedSolidsResponseSchema));
}

/** `reassignPart`: a missing part's code onto an unlinked solid (D9). Writes the model. */
export function useReassignPart() {
  const client = useQueryClient();
  return useMutation(commandMutation(client, 'reassignPart', reassignPartResponseSchema));
}

/** `deletePart`: the record goes; a part still in the model also loses its ID there. */
export function useDeletePart() {
  const client = useQueryClient();
  return useMutation(commandMutation(client, 'deletePart', deletePartResponseSchema));
}

/** `resolveDuplicateId`: one object keeps the code, the others lose it (D7). Writes the model. */
export function useResolveDuplicateId() {
  const client = useQueryClient();
  return useMutation(commandMutation(client, 'resolveDuplicateId', resolveDuplicateIdResponseSchema));
}
