// The library's materials: the 18 woods, then the owner's own (roadmap V1.9, D12).
import {
  createMaterialResponseSchema,
  materialListSchema,
  type CreateMaterialRequest,
  type CreateMaterialResponse,
  type MaterialList,
} from '@crafter/schema/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, type ApiResult } from './client.ts';
import { postCommand, type CommandResult } from './command.ts';

export const materialKeys = { list: ['materials'] as const };

export function useMaterials() {
  return useQuery<ApiResult<MaterialList>>({
    queryKey: materialKeys.list,
    queryFn: () => getJson('/api/materials', materialListSchema),
  });
}

/** A material by name and, if known, density. Never a wood (V1.9). */
export function useCreateMaterial() {
  const client = useQueryClient();
  return useMutation<CommandResult<CreateMaterialResponse>, never, CreateMaterialRequest>({
    mutationFn: (request) => postCommand('createMaterial', request, createMaterialResponseSchema),
    onSuccess: async (result) => {
      if (result.ok) await client.invalidateQueries({ queryKey: materialKeys.list });
    },
  });
}
