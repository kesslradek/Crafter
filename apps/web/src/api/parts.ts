// The parts of a design for the model view, one part's record for the panel, the design's
// `parts.glb`, and the commands on a part's record (roadmap V1.8, V1.9; FR-55, FR-56, FR-60).
import {
  confirmIdenticalGroupResponseSchema,
  designPartsResponseSchema,
  glbMediaType,
  partRecordResponseSchema,
  splitFromIdenticalGroupResponseSchema,
  type ConfirmIdenticalGroupRequest,
  type ConfirmIdenticalGroupResponse,
  type DesignPartsResponse,
  type PartRecordResponse,
  type SetGrainDirectionRequest,
  type SetLengthSourceRequest,
  type SetPartKindRequest,
  type SetPartLayerRequest,
  type SetPartMaterialRequest,
  type SetRoughSizeRequest,
  type SplitFromIdenticalGroupRequest,
  type SplitFromIdenticalGroupResponse,
} from '@crafter/schema/api';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ViewerModel } from '../viewer/model.ts';
import { getBytes, getJson, type ApiResult } from './client.ts';
import { postCommand, type CommandResult } from './command.ts';
import { designKeys, designUrl, invalidateDesign, isStaleAfterCommand } from './designs.ts';

export const partKeys = {
  list: (code: string) => [...designKeys.design(code), 'parts'] as const,
  record: (code: string, partCode: string) => [...designKeys.design(code), 'parts', partCode] as const,
  glb: (code: string, importedSha256: string) => [...designKeys.design(code), 'glb', importedSha256] as const,
};

/** Every part of the draft, with its state from the last import and whether it is complete. */
export function useDesignParts(code: string, enabled: boolean) {
  return useQuery<ApiResult<DesignPartsResponse>>({
    queryKey: partKeys.list(code),
    queryFn: () => getJson(`${designUrl(code)}/parts`, designPartsResponseSchema),
    enabled,
  });
}

/**
 * The design's `parts.glb`, parsed into what the viewer draws. Keyed by the hash of the import it
 * comes from, so a new import fetches it again and nothing else does: a second parse would
 * replace every geometry under the viewer.
 */
export function usePartsGlb(code: string, importedSha256: string | undefined) {
  return useQuery<ApiResult<ViewerModel>>({
    queryKey: partKeys.glb(code, importedSha256 ?? 'none'),
    queryFn: async () => {
      const bytes = await getBytes(`${designUrl(code)}/parts.glb`, glbMediaType);
      if (!bytes.ok) return bytes;
      // three.js is loaded with the model view, not with every page (the build's own chunk).
      const { parsePartsGlb } = await import('../viewer/model.ts');
      const parsed = await parsePartsGlb(bytes.value);
      if (!parsed.ok) return { ok: false, reason: 'unexpected-response', message: parsed.message };
      return { ok: true, value: parsed.model };
    },
    enabled: importedSha256 !== undefined,
    staleTime: Infinity,
    // Geometries are not plain data; structural sharing would only walk them.
    structuralSharing: false,
  });
}

/** One part's facts, record and what follows from them. */
export function usePartRecord(code: string, partCode: string | null) {
  return useQuery<ApiResult<PartRecordResponse>>({
    queryKey: partKeys.record(code, partCode ?? 'none'),
    queryFn: () =>
      getJson(`${designUrl(code)}/parts/${encodeURIComponent(partCode ?? '')}`, partRecordResponseSchema),
    enabled: partCode !== null,
  });
}

/** The commands that answer the part's record, each one named action (guidelines 8, rule 2). */
export type PartCommand =
  | { readonly name: 'setPartMaterial'; readonly request: SetPartMaterialRequest }
  | { readonly name: 'setPartKind'; readonly request: SetPartKindRequest }
  | { readonly name: 'setPartLayer'; readonly request: SetPartLayerRequest }
  | { readonly name: 'setGrainDirection'; readonly request: SetGrainDirectionRequest }
  | { readonly name: 'setRoughSize'; readonly request: SetRoughSizeRequest }
  | { readonly name: 'setLengthSource'; readonly request: SetLengthSourceRequest };

/**
 * Sends one command on one part. The answer is the saved record, which replaces the panel's;
 * every other read of the design (the list's completeness, the cut list) is read again.
 */
export const partCommandMutation = (client: QueryClient) => ({
  mutationFn: (command: PartCommand): Promise<CommandResult<PartRecordResponse>> =>
    postCommand(command.name, command.request, partRecordResponseSchema),
  onSuccess: async (result: CommandResult<PartRecordResponse>, command: PartCommand) => {
    if (!result.ok) return;
    const { designCode, code } = command.request;
    client.setQueryData<ApiResult<PartRecordResponse>>(partKeys.record(designCode, code), {
      ok: true,
      value: result.value,
    });
    // A part that changed layer moves to its new group in the list at once, with the parts that
    // follow it, before the list is read again.
    if (command.name === 'setPartLayer') {
      const { part } = result.value;
      client.setQueryData<ApiResult<DesignPartsResponse>>(partKeys.list(designCode), (list) =>
        list?.ok === true ? { ok: true, value: withLayer(list.value, part) } : list,
      );
    }
    await client.invalidateQueries({
      queryKey: designKeys.design(designCode),
      predicate: (query) =>
        isStaleAfterCommand(query.queryKey) &&
        query.queryKey.join('/') !== partKeys.record(designCode, code).join('/'),
    });
  },
});

/** The parts list with a part, and the group it leads, on the layer its record now says. */
export function withLayer(list: DesignPartsResponse, part: PartRecordResponse['part']): DesignPartsResponse {
  const moved = new Set(part.group.role === 'leader' ? part.group.memberCodes : [part.code]);
  return {
    ...list,
    parts: list.parts.map((p) => (moved.has(p.code) ? { ...p, layerCode: part.layerCode } : p)),
  };
}

export function usePartCommand() {
  const client = useQueryClient();
  return useMutation<CommandResult<PartRecordResponse>, never, PartCommand>(partCommandMutation(client));
}

export function useConfirmIdenticalGroup() {
  const client = useQueryClient();
  return useMutation<CommandResult<ConfirmIdenticalGroupResponse>, never, ConfirmIdenticalGroupRequest>({
    mutationFn: (request) =>
      postCommand('confirmIdenticalGroup', request, confirmIdenticalGroupResponseSchema),
    onSuccess: async (result, { designCode }) => {
      if (result.ok) await invalidateDesign(client, designCode);
    },
  });
}

export function useSplitFromIdenticalGroup() {
  const client = useQueryClient();
  return useMutation<CommandResult<SplitFromIdenticalGroupResponse>, never, SplitFromIdenticalGroupRequest>({
    mutationFn: (request) =>
      postCommand('splitFromIdenticalGroup', request, splitFromIdenticalGroupResponseSchema),
    onSuccess: async (result, { designCode }) => {
      if (result.ok) await invalidateDesign(client, designCode);
    },
  });
}
