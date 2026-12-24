// Hooks for the development routes (roadmap P0.8). Components never fetch; these do.
import { devPartListSchema, glbMediaType, type DevFixtureName, type DevPartList } from '@crafter/schema/api';
import { useQuery } from '@tanstack/react-query';
import { parsePartsGlb, type ViewerModel } from '../viewer/model.ts';
import { getBytes, getJson, type ApiResult } from './client.ts';

export const devPartListUrl = (fixture: DevFixtureName) => `/api/dev/fixtures/${fixture}/parts`;
export const devPartsGlbUrl = (fixture: DevFixtureName) => `/api/dev/fixtures/${fixture}/parts.glb`;

// The import runs once on the server and its result does not change while the page is open, so
// neither query is refetched: a second parse would replace every geometry under the viewer.
const once = { staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false } as const;

/** The fixture's part list. The first call makes the server run FreeCAD's import. */
export function useDevPartList(fixture: DevFixtureName) {
  return useQuery<ApiResult<DevPartList>>({
    queryKey: ['dev', 'fixture', fixture, 'parts'],
    queryFn: () => getJson(devPartListUrl(fixture), devPartListSchema),
    ...once,
  });
}

/** The fixture's `parts.glb`, parsed into what the viewer draws. */
export function useDevModel(fixture: DevFixtureName) {
  return useQuery<ApiResult<ViewerModel>>({
    queryKey: ['dev', 'fixture', fixture, 'model'],
    queryFn: async () => {
      const bytes = await getBytes(devPartsGlbUrl(fixture), glbMediaType);
      if (!bytes.ok) return bytes;
      const parsed = await parsePartsGlb(bytes.value);
      if (!parsed.ok) return { ok: false, reason: 'unexpected-response', message: parsed.message };
      return { ok: true, value: parsed.model };
    },
    // Geometries are not plain data; structural sharing would only walk them.
    structuralSharing: false,
    ...once,
  });
}
