import { QueryClient } from '@tanstack/react-query';

/** One per page load. Query functions return typed results instead of throwing, so nothing retries. */
export const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
