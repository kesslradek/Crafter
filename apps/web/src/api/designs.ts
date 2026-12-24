// Designs: the list, one design with its model's state, the reconciliation counts the shell needs,
// and the commands that make a design and bring its model in (roadmap V1.1, V1.2, D21).
// Components never fetch; these hooks do.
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
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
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
};

export const designUrl = (code: string) => `/api/designs/${encodeURIComponent(code)}`;

const detailQuery = (code: string) => ({
  queryKey: designKeys.detail(code),
  queryFn: () => getJson(designUrl(code), designDetailSchema),
});

const reconciliationQuery = (code: string, enabled: boolean) => ({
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

/** The last import against the plan. Only asked for once a model has been imported. */
export function useReconciliation(code: string, enabled: boolean) {
  return useQuery<ApiResult<ReconciliationResponse>>(reconciliationQuery(code, enabled));
}

export function useReconciliations(entries: readonly { code: string; enabled: boolean }[]) {
  return useQueries({ queries: entries.map((entry) => reconciliationQuery(entry.code, entry.enabled)) });
}

/** After a command on a design: every read of that design, and the list, are stale. */
export async function invalidateDesign(client: QueryClient, code: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: designKeys.design(code) }),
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

/** Runs FreeCAD on the server; a second or two for the hex pendant. */
export function useImportModel() {
  const client = useQueryClient();
  return useMutation<CommandResult<ImportModelResponse>, never, { designCode: string }>({
    mutationFn: (request) => postCommand('importModel', request, importModelResponseSchema),
    // Refused or not, the model's state may have moved on: read it again.
    onSettled: async (_result, _error, { designCode }) => {
      await invalidateDesign(client, designCode);
    },
  });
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
