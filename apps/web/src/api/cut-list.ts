// The cut list's reads and the one command its screen sends (roadmap V1.10, FR-05, FR-04, FR-01).
// Components never fetch; these hooks do. The query options are exported for tests.
import {
  cutListPrintResponseSchema,
  cutListResponseSchema,
  designDetailSchema,
  type CutListPrintResponse,
  type CutListResponse,
  type DesignDetail,
} from '@crafter/schema/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postCommand, type ApiResult } from './client.ts';
import { designKey } from './reconcile.ts';

const designPath = (designCode: string) => `/api/designs/${encodeURIComponent(designCode)}`;

export const cutListQuery = (designCode: string) => ({
  queryKey: [...designKey(designCode), 'cut-list'] as const,
  queryFn: (): Promise<ApiResult<CutListResponse>> =>
    getJson(`${designPath(designCode)}/cut-list`, cutListResponseSchema),
});

/** The cut list of the design's draft, worked out by the server on every read. */
export function useCutList(designCode: string) {
  return useQuery(cutListQuery(designCode));
}

export const cutListPrintQuery = (designCode: string) => ({
  queryKey: [...designKey(designCode), 'cut-list', 'print'] as const,
  queryFn: (): Promise<ApiResult<CutListPrintResponse>> =>
    getJson(`${designPath(designCode)}/cut-list/print`, cutListPrintResponseSchema),
  // The issue time is made by the server for this request: one print, one time, so the sheets
  // are not read again behind the owner's back while the page is open.
  staleTime: Infinity,
  refetchOnWindowFocus: false,
});

/** The cut list with its title block, for the printed sheets. */
export function useCutListPrint(designCode: string) {
  return useQuery(cutListPrintQuery(designCode));
}

export const designDetailsQuery = (designCode: string) => ({
  queryKey: [...designKey(designCode), 'details'] as const,
  queryFn: (): Promise<ApiResult<DesignDetail>> => getJson(designPath(designCode), designDetailSchema),
});

/** The design's details, read so that setting the moisture content keeps the other two values. */
export function useDesignDetails(designCode: string) {
  return useQuery(designDetailsQuery(designCode));
}

export type DesignDetailsBody = {
  designCode: string;
  intendedUse: string | null;
  roomConditions: string | null;
  targetMoistureContentPct: number | null;
};

/** `updateDesignDetails` (D21): all three values at once. */
export function useUpdateDesignDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['command', 'updateDesignDetails'] as const,
    mutationFn: (body: DesignDetailsBody): Promise<ApiResult<DesignDetail>> =>
      postCommand('updateDesignDetails', body, designDetailSchema),
    onSettled: () => queryClient.invalidateQueries(),
  });
}
