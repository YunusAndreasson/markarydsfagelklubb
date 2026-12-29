import type { QueryClient } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/react-query-persist-client';

/** Keep inactive queries for as long as their persisted cache is usable. */
export const CACHE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** Reference registers stay fresh for this process; cold-start restore invalidates them. */
export const catalogQueryPolicy = {
  staleTime: Infinity,
  refetchOnWindowFocus: false,
} as const;

/** A foreground return must refresh reports even inside the two-minute stale window. */
export const reportQueryPolicy = { refetchOnWindowFocus: 'always' } as const;

const BACKEND_QUERY_ROOTS = new Set([
  'species', 'locations', 'feed', 'observation', 'member', 'alerts', 'profile',
]);

/** Runs after disk hydration, before observers resume. Keeps cached content and
 * marks backend data stale without starting requests before auth is ready.
 * Cached reverse-geocoded street names are independent of backend updates. */
export function prepareQueriesForColdStart(client: QueryClient): Promise<void> {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => BACKEND_QUERY_ROOTS.has(String(queryKey[0])),
    refetchType: 'none',
  });
}

/** Marks a feed row the server has not confirmed yet. */
export const OPTIMISTIC_ID_PREFIX = 'optimistic-';

/**
 * What may cross between memory and disk, in either direction: only what the
 * server has confirmed. Applied on restore too, because a phone can hold a cache
 * written by an older version.
 *   - No mutations: a report is sent while its author watches, never on a later start.
 *   - No optimistic feed rows: they would show an unsent report as published.
 *   - Data whose last refresh failed is still good data, so it is kept without the error.
 */
export function confirmedDataOnly(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries.flatMap((query) => {
    const state = query.state.status === 'error'
      ? { ...query.state, status: 'success' as const, error: null, fetchFailureCount: 0, fetchFailureReason: null }
      : query.state;
    if (query.queryKey[0] !== 'feed' || !Array.isArray(state.data)) return [{ ...query, state }];
    const rows = state.data as { id: string }[];
    const data = rows.filter((row) => !row.id.startsWith(OPTIMISTIC_ID_PREFIX));
    // The feed was never fetched, only written to: saving [] would claim it is empty.
    if (data.length === 0 && rows.length > 0) return [];
    return [{ ...query, state: { ...state, data } }];
  });
  return { ...client, clientState: { mutations: [], queries } };
}
