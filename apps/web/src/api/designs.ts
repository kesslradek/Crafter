// Designs: the list, one design with its model's state, the reconciliation read (the shell's
// count, the model view's notices and the reconcile screen all share it), and the commands that
// make a design and bring its model in (roadmap V1.1, V1.2, V1.7, D21). Components never fetch;
// these hooks do.
import {
  attachModelFields,
  attachModelResponseSchema,
  designDetailSchema,
  designListSchema,
  importModelResponseSchema,
  reconciliationResponseSchema,
  type AttachModelResponse,
  type CreateDesignRequest,
  type DesignDetail,
  type DesignList,
  type ImportModelResponse,
  type ReconciliationResponse,
  type UpdateDesignDetailsRequest,
} from '@crafter/schema/api';
import {
  useMutation,
  useMutationState,
  useQueries,
  useQuery,
  useQueryClient,
  type Mutation,
  type QueryClient,
} from '@tanstack/react-query';
import { getJson, type ApiResult } from './client.ts';
import { postCommand, postForm, type CommandResult } from './command.ts';

/**
 * Every query of a design starts with `['designs', code]`, so one invalidation after a command
 * refreshes all its reads, the other screens' included.
 */
export const designKeys = {
  all: ['designs'] as const,
  list: () => ['designs', 'list'] as const,
  design: (code: string) => ['designs', code] as const,
  detail: (code: string) => ['designs', code, 'detail'] as const,
  reconciliation: (code: string) => ['designs', code, 'reconciliation'] as const,
  cutList: (code: string) => ['designs', code, 'cut-list'] as const,
  cutListPrint: (code: string) => ['designs', code, 'cut-list', 'print'] as const,
};

export const designUrl = (code: string) => `/api/designs/${encodeURIComponent(code)}`;

const detailQuery = (code: string) => ({
  queryKey: designKeys.detail(code),
  queryFn: () => getJson(designUrl(code), designDetailSchema),
});

export const reconciliationQuery = (code: string, enabled = true) => ({
  queryKey: designKeys.reconciliation(code),
  queryFn: () => getJson(`${designUrl(code)}/reconciliation`, reconciliationResponseSchema),
  enabled,
});

/** Every design of the library. */
export function useDesigns() {
  return useQuery<ApiResult<DesignList>>({
    queryKey: designKeys.list(),
    queryFn: () => getJson('/api/designs', designListSchema),
  });
}

/** One design, its draft and its model's state now (the file hashed on every read). */
export function useDesign(code: string) {
  return useQuery<ApiResult<DesignDetail>>(detailQuery(code));
}

/** Several designs at once, for the list's model column. */
export function useDesignDetails(codes: readonly string[]) {
  return useQueries({ queries: codes.map((code) => detailQuery(code)) });
}

/**
 * The last import against the plan, computed by the server on every read. The shell asks for it
 * only once a model has been imported; the reconcile screen always does, and shows the refusal.
 */
export function useReconciliation(code: string, enabled: boolean) {
  return useQuery<ApiResult<ReconciliationResponse>>(reconciliationQuery(code, enabled));
}

export function useReconciliations(entries: readonly { code: string; enabled: boolean }[]) {
  return useQueries({ queries: entries.map((entry) => reconciliationQuery(entry.code, entry.enabled)) });
}

/**
 * Whether a query of the design is read again after a command. All are, but the drawing: it is
 * keyed by the hash of the import it comes from, so a command that changes it changes its key,
 * and reading the same bytes again would only replace every geometry under the viewer.
 */
export const isStaleAfterCommand = (queryKey: readonly unknown[]): boolean => queryKey[2] !== 'glb';

/** After a command on a design: every read of that design, and the list, are stale. */
export async function invalidateDesign(client: QueryClient, code: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({
      queryKey: designKeys.design(code),
      predicate: (query) => isStaleAfterCommand(query.queryKey),
    }),
    client.invalidateQueries({ queryKey: designKeys.list() }),
  ]);
}

export function useCreateDesign() {
  const client = useQueryClient();
  return useMutation<CommandResult<DesignDetail>, never, CreateDesignRequest>({
    mutationFn: (request) => postCommand('createDesign', request, designDetailSchema),
    onSuccess: async (result) => {
      if (result.ok) await client.invalidateQueries({ queryKey: designKeys.list() });
    },
  });
}

export function useAttachModel() {
  const client = useQueryClient();
  return useMutation<CommandResult<AttachModelResponse>, never, { designCode: string; file: File }>({
    mutationFn: ({ designCode, file }) => {
      const form = new FormData();
      form.append(attachModelFields.designCode, designCode);
      form.append(attachModelFields.file, file, file.name);
      return postForm('attachModel', form, attachModelResponseSchema);
    },
    onSuccess: async (result, { designCode }) => {
      if (result.ok) await invalidateDesign(client, designCode);
    },
  });
}

/** Every import runs under this one key, whichever button started it: the shell's or a screen's. */
export const importModelKey = ['command', 'importModel'] as const;

export const importModelMutation = (client: QueryClient) => ({
  mutationKey: importModelKey,
  mutationFn: (request: { designCode: string }): Promise<CommandResult<ImportModelResponse>> =>
    postCommand('importModel', request, importModelResponseSchema),
  // Refused or not, the model's state may have moved on: every read of the design is read again.
  onSettled: async (_result: unknown, _error: unknown, { designCode }: { designCode: string }) => {
    await invalidateDesign(client, designCode);
  },
});

/**
 * Runs FreeCAD on the server; a second or two for the hex pendant. The answer is a typed result,
 * never a thrown error. Whichever component starts it, `useLastImport` shows it everywhere.
 */
export function useImportModel() {
  const client = useQueryClient();
  return useMutation(importModelMutation(client));
}

/** The latest import of a design started in this page load, whichever button started it. */
export type LastImportAttempt =
  | { readonly state: 'none' }
  | { readonly state: 'running' }
  | { readonly state: 'done'; readonly result: CommandResult<ImportModelResponse>; readonly at: number };

const isImportOf = (code: string) => (mutation: Mutation) => {
  const variables: unknown = mutation.state.variables;
  return (
    typeof variables === 'object' &&
    variables !== null &&
    'designCode' in variables &&
    variables.designCode === code
  );
};

/** Only `importModelMutation` runs under the key, so its data is that mutation's parsed result. */
const importResultOf = (data: unknown) => data as CommandResult<ImportModelResponse> | undefined;

export function useLastImport(code: string): LastImportAttempt {
  const attempts = useMutationState<{
    status: string;
    data: CommandResult<ImportModelResponse> | undefined;
    at: number;
  }>({
    filters: { mutationKey: importModelKey, predicate: isImportOf(code) },
    select: (mutation) => ({
      status: mutation.state.status,
      data: importResultOf(mutation.state.data),
      at: mutation.state.submittedAt,
    }),
  });
  const last = attempts.at(-1);
  if (last === undefined) return { state: 'none' };
  if (last.status === 'pending') return { state: 'running' };
  if (last.data === undefined) return { state: 'none' };
  return { state: 'done', result: last.data, at: last.at };
}

export function useUpdateDesignDetails() {
  const client = useQueryClient();
  return useMutation<CommandResult<DesignDetail>, never, UpdateDesignDetailsRequest>({
    mutationFn: (request) => postCommand('updateDesignDetails', request, designDetailSchema),
    onSuccess: async (result, { designCode }) => {
      if (!result.ok) return;
      client.setQueryData<ApiResult<DesignDetail>>(designKeys.detail(designCode), {
        ok: true,
        value: result.value,
      });
      await invalidateDesign(client, designCode);
    },
  });
}
