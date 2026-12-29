import 'expo-sqlite/localStorage/install';
import { createClient, type Session } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import type { Database } from '@/lib/database.types';

// No `react-native-url-polyfill`: Expo installs a WHATWG `URL`/`URLSearchParams`
// global (IDNA-aware as of SDK 58). The polyfill Supabase's quickstart imports
// would only replace it with an older implementation.

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    'Saknar EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. ' +
      'Kopiera .env.example till .env.',
  );
}

// `expo-sqlite/localStorage/install` installs a Web Storage-compatible global
// `localStorage` backed by SQLite (already used by the M2 theme persistence).
// Reach it through globalThis with a typed shim so this compiles without
// pulling the DOM lib into the React Native type environment.
type WebStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};
const storage = (globalThis as unknown as { localStorage: WebStorageLike }).localStorage;

// The key supabase-js derives by default, named so the stored session can be read
// back below. Changing it would sign every member out.
const STORAGE_KEY = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

/**
 * The session on disk, expired or not. When a refresh fails only because the network
 * is away, supabase-js keeps the session stored but reports none; that is still a
 * signed-in member. A refresh the server *rejects* removes it, so this never
 * outlives a sign-out.
 */
export function readStoredSession(): Session | null {
  try {
    const stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
    return stored?.refresh_token && stored.user ? stored : null;
  } catch {
    return null;
  }
}

/** React Native's fetch has no time limit of its own: a dead network would lock the
 *  composer, whose exits are closed while it saves, for ever. */
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

const guardedFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  // While the stored token can't be renewed, supabase-js sends data requests with the
  // public key (or, to functions, no key). Row-level security answers with empty rows,
  // not an error, which would read as an empty club and overwrite the saved feed.
  // Fail them as the offline requests they are.
  const authorization = new Headers(init?.headers).get('Authorization');
  if (
    /\/(rest|storage|functions)\/v1\//.test(url) &&
    (!authorization || authorization === `Bearer ${supabasePublishableKey}`) &&
    readStoredSession() !== null
  ) {
    throw new TypeError('Network request failed');
  }

  const controller = new AbortController();
  const caller = init?.signal;
  const onCallerAbort = () => controller.abort(caller?.reason);
  if (caller?.aborted) onCallerAbort();
  else caller?.addEventListener('abort', onCallerAbort);

  // Named AbortError because postgrest-js repeats a failed read three times unless it
  // was aborted. The timer is left running after the headers arrive, so it also
  // covers a body that never comes; once the body is read it does nothing.
  const timedOut = Object.assign(new Error('Network request timed out'), { name: 'AbortError' });
  const isUpload = url.includes('/storage/v1/') && init?.method === 'PUT';
  setTimeout(() => controller.abort(timedOut), isUpload ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    throw controller.signal.reason === timedOut ? timedOut : error;
  }
};

// Shared backend with the mafk web app. The publishable key (sb_publishable_*)
// is safe to ship in the client — Row Level Security is the real boundary (M4).
export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
  global: { fetch: guardedFetch },
  auth: {
    storageKey: STORAGE_KEY,
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // PKCE so the email magic-link carries a `?code=` we redeem on this device
    // with `exchangeCodeForSession` (M5). The code verifier is held in `storage`
    // between sending the link and opening it — hence "open the link on this
    // device". Native ID-token sign-in (Apple/Google) is a separate flow and is
    // unaffected by this.
    flowType: 'pkce',
  },
});

// Dev-only: expose the live client on `globalThis` so a connected debugger can
// drive auth (e.g. provision a throwaway test account) during local QA without
// ever shipping a handle in a release build. Guarded by `__DEV__`, so it is
// dead-code-eliminated from production bundles.
if (__DEV__) {
  (globalThis as unknown as { __sb?: typeof supabase }).__sb = supabase;
}

// Supabase's React Native guidance: drive token auto-refresh by app foreground
// state (on top of `autoRefreshToken`). Stop refreshing in the background,
// resume on return to foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    void supabase.auth.startAutoRefresh();
  } else {
    void supabase.auth.stopAutoRefresh();
  }
});
