// The reconcile screen's reads and commands (roadmap V1.7, guidelines 7.4, FR-61). Components never
// fetch; these hooks do. Each query and mutation is also exported as plain options, so a test can
// run it against a stubbed `fetch` with a plain QueryClient, without a DOM.
import {
  adoptPartsResponseSchema,
  confirmUnlinkedSolidsResponseSchema,
  deletePartResponseSchema,
  designDetailSchema,
  importModelResponseSchema,
  reassignPartResponseSchema,
  reconciliationResponseSchema,
  resolveDuplicateIdResponseSchema,
  type DesignDetail,
  type ImportModelResponse,
  type ReconciliationResponse,
} from '@crafter/schema/api';
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { z } from 'zod';
import { getJson, postCommand, type ApiResult } from './client.ts';

export const reconciliationUrl = (designCode: string) =>
  `/api/designs/${encodeURIComponent(designCode)}/reconciliation`;

/** Every query about one design starts with this key, so one invalidation reaches them all. */
export const designKey = (designCode: string) => ['design', designCode] as const;

export const reconciliationQuery = (designCode: string) => ({
  queryKey: [...designKey(designCode), 'reconciliation'] as const,
  queryFn: (): Promise<ApiResult<ReconciliationResponse>> =>
    getJson(reconciliationUrl(designCode), reconciliationResponseSchema),
});

/** The last import of the design against its plan, as the reconcile screen shows it. */
export function useReconciliation(designCode: string) {
  return useQuery(reconciliationQuery(designCode));
}

/**
 * A command that writes the model or the plan changes what every read of the design says (its
 * parts, its `parts.glb`, its cut list), and an import changes the design itself. So a settled
 * command marks every query stale; the page reads again what it shows.
 */
const afterCommand = (queryClient: QueryClient) => () => queryClient.invalidateQueries();

/** The key every import of a design runs under, wherever its button is (the shell or this screen). */
export const importModelKey = (designCode: string) => ['command', 'importModel', designCode] as const;

export const importModelMutation = (queryClient: QueryClient, designCode: string) => ({
  mutationKey: importModelKey(designCode),
  mutationFn: (): Promise<ApiResult<ImportModelResponse>> =>
    postCommand('importModel', { designCode }, importModelResponseSchema),
  onSettled: afterCommand(queryClient),
});

/**
 * Runs `importModel`. The result is a typed answer, never a thrown error; any component can read
 * the latest one with `useLastImport`, so a failure started from the shell's "Import again" is
 * shown on this screen too.
 */
export function useImportModel(designCode: string) {
  const queryClient = useQueryClient();
  return useMutation(importModelMutation(queryClient, designCode));
}

/** The latest import of the design started in this page load, whichever button started it. */
export type LastImportAttempt =
  | { readonly state: 'none' }
  | { readonly state: 'running' }
  | { readonly state: 'done'; readonly result: ApiResult<ImportModelResponse>; readonly at: number };

export function useLastImport(designCode: string): LastImportAttempt {
  const attempts = useMutationState({
    filters: { mutationKey: importModelKey(designCode) },
    select: (mutation) => ({
      status: mutation.state.status,
      data: mutation.state.data as ApiResult<ImportModelResponse> | undefined,
      at: mutation.state.submittedAt,
    }),
  });
  const last = attempts[attempts.length - 1];
  if (last === undefined) return { state: 'none' };
  if (last.status === 'pending') return { state: 'running' };
  if (last.data === undefined) return { state: 'none' };
  return { state: 'done', result: last.data, at: last.at };
}

/** The body of each reconcile command, as `@crafter/schema/api` takes it. */
export type CommandBodies = {
  adoptParts: { designCode: string; codes: readonly string[] };
  confirmUnlinkedSolids: { designCode: string; objectNames: readonly string[] };
  reassignPart: { designCode: string; code: string; objectName: string };
  deletePart: { designCode: string; code: string };
  resolveDuplicateId: { designCode: string; crafterId: string; keepObjectName: string };
};

/** One reconcile command as mutation options: `postCommand` and the invalidation after it. */
export const commandMutation = <Name extends keyof CommandBodies, T>(
  queryClient: QueryClient,
  name: Name,
  schema: z.ZodType<T>,
) => ({
  mutationKey: ['command', name] as const,
  mutationFn: (body: CommandBodies[Name]): Promise<ApiResult<T>> => postCommand(name, body, schema),
  onSettled: afterCommand(queryClient),
});

/** `adoptParts`: parts found with IDs the plan does not know. Writes the plan only. */
export function useAdoptParts() {
  const queryClient = useQueryClient();
  return useMutation(commandMutation(queryClient, 'adoptParts', adoptPartsResponseSchema));
}

/** `confirmUnlinkedSolids`: the solids get the next codes in this order (D10). Writes the model. */
export function useConfirmUnlinkedSolids() {
  const queryClient = useQueryClient();
  return useMutation(
    commandMutation(queryClient, 'confirmUnlinkedSolids', confirmUnlinkedSolidsResponseSchema),
  );
}

/** `reassignPart`: a missing part's code onto an unlinked solid (D9). Writes the model. */
export function useReassignPart() {
  const queryClient = useQueryClient();
  return useMutation(commandMutation(queryClient, 'reassignPart', reassignPartResponseSchema));
}

/** `deletePart`: the record goes; a part still in the model also loses its ID there. */
export function useDeletePart() {
  const queryClient = useQueryClient();
  return useMutation(commandMutation(queryClient, 'deletePart', deletePartResponseSchema));
}

/** `resolveDuplicateId`: one object keeps the code, the others lose it (D7). Writes the model. */
export function useResolveDuplicateId() {
  const queryClient = useQueryClient();
  return useMutation(commandMutation(queryClient, 'resolveDuplicateId', resolveDuplicateIdResponseSchema));
}

/**
 * The design itself, for the development routes' stand-in shell only (`/dev/reconcile/:code` and
 * the cut list's). The real shell reads it through its own hook; delete this with the dev routes.
 */
export const devDesignQuery = (designCode: string) => ({
  queryKey: [...designKey(designCode), 'dev-shell'] as const,
  queryFn: (): Promise<ApiResult<DesignDetail>> =>
    getJson(`/api/designs/${encodeURIComponent(designCode)}`, designDetailSchema),
});

export function useDevDesign(designCode: string) {
  return useQuery(devDesignQuery(designCode));
}
