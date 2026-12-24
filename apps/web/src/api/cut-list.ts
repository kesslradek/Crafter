// The cut list's reads (roadmap V1.10, FR-05, FR-04, FR-01). Keyed under the design
// (`designKeys`), so every command on the design, a part edit on the model view included, makes
// them stale. Components never fetch; these hooks do. The query options are exported for tests.
import {
  cutListPrintResponseSchema,
  cutListResponseSchema,
  type CutListPrintResponse,
  type CutListResponse,
} from '@crafter/schema/api';
import { useQuery } from '@tanstack/react-query';
import { getJson, type ApiResult } from './client.ts';
import { designKeys, designUrl } from './designs.ts';

export const cutListQuery = (designCode: string) => ({
  queryKey: designKeys.cutList(designCode),
  queryFn: (): Promise<ApiResult<CutListResponse>> =>
    getJson(`${designUrl(designCode)}/cut-list`, cutListResponseSchema),
});

/** The cut list of the design's draft, worked out by the server on every read. */
export function useCutList(designCode: string) {
  return useQuery(cutListQuery(designCode));
}

export const cutListPrintQuery = (designCode: string) => ({
  queryKey: designKeys.cutListPrint(designCode),
  queryFn: (): Promise<ApiResult<CutListPrintResponse>> =>
    getJson(`${designUrl(designCode)}/cut-list/print`, cutListPrintResponseSchema),
  // The issue time is made by the server for this request: one print, one time, so the sheets
  // are not read again behind the owner's back while the page is open.
  staleTime: Infinity,
  refetchOnWindowFocus: false,
});

/** The cut list with its title block, for the printed sheets. */
export function useCutListPrint(designCode: string) {
  return useQuery(cutListPrintQuery(designCode));
}
