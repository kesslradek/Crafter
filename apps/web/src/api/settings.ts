// The library's settings the screens use: the author printed in every title block (D20).
import { authorResponseSchema, type AuthorResponse } from '@crafter/schema/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postCommand, type ApiResult } from './client.ts';

export const authorQuery = {
  queryKey: ['settings', 'author'] as const,
  queryFn: (): Promise<ApiResult<AuthorResponse>> => getJson('/api/settings/author', authorResponseSchema),
};

/** The author, null until it is set. */
export function useAuthor() {
  return useQuery(authorQuery);
}

/** `setAuthor`: the one name in the library's settings. Every read is stale after it, the print data included. */
export function useSetAuthor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['command', 'setAuthor'] as const,
    mutationFn: (name: string): Promise<ApiResult<AuthorResponse>> =>
      postCommand('setAuthor', { name }, authorResponseSchema),
    onSettled: () => queryClient.invalidateQueries(),
  });
}
