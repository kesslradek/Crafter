// The library's settings the screens use: the author printed in every title block (D20).
import { authorResponseSchema, type AuthorResponse } from '@crafter/schema/api';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getJson, type ApiResult } from './client.ts';
import { postCommand, type CommandResult } from './command.ts';
import { designKeys } from './designs.ts';

export const settingsKeys = { author: ['settings', 'author'] as const };

export const authorQuery = {
  queryKey: settingsKeys.author,
  queryFn: (): Promise<ApiResult<AuthorResponse>> => getJson('/api/settings/author', authorResponseSchema),
};

/** The author, null until it is set. */
export function useAuthor() {
  return useQuery(authorQuery);
}

export const setAuthorMutation = (client: QueryClient) => ({
  mutationKey: ['command', 'setAuthor'] as const,
  mutationFn: (name: string): Promise<CommandResult<AuthorResponse>> =>
    postCommand('setAuthor', { name }, authorResponseSchema),
  // The author is printed in every design's title block: the author and every print read are stale.
  onSettled: async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: settingsKeys.author }),
      client.invalidateQueries({
        queryKey: designKeys.all,
        predicate: (query) => query.queryKey[2] === 'cut-list' && query.queryKey[3] === 'print',
      }),
    ]);
  },
});

/** `setAuthor`: the one name in the library's settings. */
export function useSetAuthor() {
  const client = useQueryClient();
  return useMutation(setAuthorMutation(client));
}
