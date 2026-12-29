import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { requireUserId } from '@/lib/query/session';
import { readStoredSession, supabase } from './supabase';

const disk = vi.hoisted(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://club.example.test';
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  const map = new Map<string, string>();
  Object.assign(globalThis, {
    __DEV__: false,
    localStorage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    },
  });
  return map;
});
vi.mock('expo-sqlite/localStorage/install', () => ({}));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => {} } }));

const KEY = 'sb-club-auth-token';
function signIn(expiresInSeconds: number) {
  disk.set(KEY, JSON.stringify({
    access_token: 'member-token', refresh_token: 'r', token_type: 'bearer',
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user: { id: 'member' },
  }));
}

/** Never answers; ends only when the request is aborted, like a dead network. */
const hang = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  if (init?.signal?.aborted) reject(init.signal.reason);
  init?.signal?.addEventListener('abort', () => reject(new Error('fetch canceled')));
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', hang);
  hang.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  disk.clear();
  onlineManager.setOnline(true);
});

/** Whether the request has settled `ms` from now, and with what. */
async function after<T>(ms: number, request: PromiseLike<T>) {
  let result: T | undefined;
  void request.then((value) => { result = value; });
  await vi.advanceTimersByTimeAsync(ms);
  return result;
}

it('gives up on a silent network after 15 s, without repeating the read', async () => {
  signIn(3600);
  const read = supabase.from('observations').select('id');
  expect(await after(14_000, read.then((r) => r))).toBeUndefined();
  signIn(3600);
  hang.mockClear();
  const result = await after(15_000, supabase.from('observations').select('id').then((r) => r));
  expect(result?.error?.message).toContain('timed out');
  expect(hang).toHaveBeenCalledOnce();
});

it('gives a photo upload 60 s', async () => {
  signIn(3600);
  let result: { error: unknown } | undefined;
  void supabase.storage.from('user-uploads')
    .uploadToSignedUrl('member/a.jpg', 'token', new Uint8Array([1]))
    .then((r) => { result = r; });
  await vi.advanceTimersByTimeAsync(59_000);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(result?.error).toBeTruthy();
});

it('still ends a request when its caller does', async () => {
  signIn(3600);
  const caller = new AbortController();
  const read = supabase.from('observations').select('id').abortSignal(caller.signal).then((r) => r);
  await vi.advanceTimersByTimeAsync(10);
  caller.abort();
  expect((await after(10, read))?.error).toBeTruthy();
});

it('never asks for data with the public key while a member is signed in', async () => {
  signIn(-10);
  const read = supabase.from('observations').select('id').then((r) => r);
  const alert = supabase.functions.invoke('anything');
  const [feed, call] = [await after(90_000, read), await after(1_000, alert)];
  expect(feed?.error?.message).toContain('Network request failed');
  expect(call?.error).toBeTruthy();
  expect(hang.mock.calls.every(([url]) => String(url).includes('/auth/v1/'))).toBe(true);
  // The failed renewal is not a sign-out.
  expect(readStoredSession()?.user.id).toBe('member');
});

it('lets a signed-out request through with the public key', async () => {
  void supabase.from('observations').select('id').then(() => {});
  await vi.advanceTimersByTimeAsync(10);
  expect(String(hang.mock.calls[0]?.[0])).toContain('/rest/v1/observations');
});

it('refuses a write at once when offline with an expired session', async () => {
  signIn(-10);
  onlineManager.setOnline(false);
  await expect(requireUserId()).rejects.toThrow('Network request failed');
  expect(hang).not.toHaveBeenCalled();
});
