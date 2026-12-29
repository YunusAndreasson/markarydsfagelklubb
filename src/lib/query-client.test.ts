import { MutationObserver, onlineManager } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { stringify } from 'superjson';
import { afterEach, expect, it, vi } from 'vitest';

import { PERSIST_BUSTER, persister, queryClient } from './query-client';

const disk = vi.hoisted(() => {
  const map = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
  return map;
});
vi.mock('expo-sqlite/localStorage/install', () => ({}));
vi.mock('@/lib/query-focus', () => ({ watchQueryFocus: () => () => {} }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: () => new Promise(() => {}),
  addNetworkStateListener: () => ({ remove: () => {} }),
}));

const KEY = 'mafk.queryCache';
const options = { queryClient, persister, buster: PERSIST_BUSTER };

afterEach(() => {
  queryClient.clear();
  queryClient.unmount();
  disk.clear();
  onlineManager.setOnline(true);
});

it('fails a write at once without a connection, and never sends it later', async () => {
  queryClient.mount();
  onlineManager.setOnline(false);
  const send = vi.fn(async () => { throw new TypeError('Network request failed'); });
  const mutation = new MutationObserver(queryClient, { mutationFn: send });
  await expect(mutation.mutate()).rejects.toThrow('Network request failed');
  onlineManager.setOnline(true);
  await queryClient.resumePausedMutations();
  expect(send).toHaveBeenCalledOnce();
});

it('drops an unsent report that an older version left on the disk', async () => {
  const query = (queryKey: string[], data: unknown) => ({
    queryKey, queryHash: JSON.stringify(queryKey), dehydratedAt: 1,
    state: { data, dataUpdatedAt: 1, status: 'success', fetchStatus: 'idle' },
  });
  disk.set(KEY, stringify({
    buster: PERSIST_BUSTER,
    timestamp: Date.now(),
    clientState: {
      mutations: [{ state: { isPaused: true, status: 'pending', variables: { speciesId: 1 } } }],
      queries: [query(['feed'], [{ id: 'optimistic-1' }, { id: 'saved' }])],
    },
  }));
  await persistQueryClientRestore(options);
  expect(queryClient.getMutationCache().getAll()).toEqual([]);
  expect(queryClient.getQueryData(['feed'])).toEqual([{ id: 'saved' }]);
});

it('saves good data after a failed refresh, but no unconfirmed report', async () => {
  queryClient.setQueryData(['feed'], [{ id: 'optimistic-2' }, { id: 'saved' }]);
  await queryClient.query({
    queryKey: ['feed'], retry: false, staleTime: 0,
    queryFn: () => Promise.reject(new Error('offline')),
  }).catch(() => {});
  expect(queryClient.getQueryState(['feed'])?.status).toBe('error');

  await persistQueryClientSave(options);
  await vi.waitFor(() => expect(disk.has(KEY)).toBe(true));
  expect(disk.get(KEY)).not.toContain('optimistic-');
  queryClient.clear();
  await persistQueryClientRestore(options);
  expect(queryClient.getQueryState(['feed'])).toMatchObject({
    status: 'success', error: null, data: [{ id: 'saved' }],
  });
});
