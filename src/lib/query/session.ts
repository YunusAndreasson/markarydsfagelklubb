import { onlineManager } from '@tanstack/react-query';

import { readStoredSession, supabase } from '@/lib/supabase';

/** supabase-js renews a token this long before it expires. */
const EXPIRY_MARGIN_MS = 90_000;

/**
 * The current authed user's id, or throw. Direct-client writes need it for the
 * NOT NULL `user_id` and the `${userId}/...` storage path scheme. RLS (M4)
 * independently enforces ownership — this is for building the payload, not for
 * security. Reads the locally persisted session (no network round-trip, unless the
 * token has to be renewed).
 */
export async function requireUserId(): Promise<string> {
  // Renewing an expired token without a connection is retried for almost 30 s before
  // it gives up. Say so at once instead.
  const stored = readStoredSession();
  const expiresAt = (stored?.expires_at ?? Infinity) * 1000;
  if (!onlineManager.isOnline() && expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
    throw new TypeError('Network request failed');
  }
  const { data } = await supabase.auth.getSession();
  // A token that couldn't be renewed is reported as no session; the request that
  // follows then fails as the network error it is.
  const userId = (data.session ?? readStoredSession())?.user.id;
  if (!userId) throw new Error('Inte inloggad');
  return userId;
}
