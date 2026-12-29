/**
 * App-wide authentication state, backed by Supabase Auth.
 *
 * Identity is intentionally minimal — a Supabase `auth.users` row giving
 * `{ id, email }` — mirroring the web app. `user.id` ties a person to their
 * profile and observations and is the subject RLS (M4) scopes every write to.
 *
 * The provider seeds from the persisted session (`getSession`) then tracks
 * `onAuthStateChange`, so external sign-outs and token refreshes stay in sync.
 * `initialized` flips true after the first resolution; the root layout holds the
 * splash until then so there's no sign-in flash on a warm start. Without signal an
 * expired session can't be renewed; the stored one still counts as signed in.
 *
 * Sign-in deviates from the web's magic-link: native social sign-in via
 * `signInWithIdToken` (Apple on iOS, Google on Android/iOS), with the email
 * magic-link kept as a secondary, deep-link-redeemed fallback.
 */

import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import type { Session, User } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { sv } from '@/lib/i18n/sv';
import { magicLinkFailure } from '@/lib/auth/magic-link-error';
import {
  composeDisplayName,
  setPendingDisplayName,
} from '@/lib/auth/pending-display-name';
import { createStrictContext } from '@/lib/create-strict-context';
import { EMPTY_FILTER } from '@/lib/feed-filter';
import { setFeedFilter } from '@/lib/feed-filter-store';
import { persister, queryClient } from '@/lib/query-client';
import { stopPushRegistration } from '@/lib/push-registration';
import { unregisterCurrentDeviceToken } from '@/lib/query/push-tokens';
import { readStoredSession, supabase } from '@/lib/supabase';
import { emailInput } from '@/lib/validation/auth';

// The *Web* OAuth client id — Supabase verifies the Google ID token against it,
// and the native lib needs it to request an ID token at all. Lives in `.env`
// (see `.env.example`). Without it, `signInWithGoogle` reports a clear error.
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

// Configure the native Google client once at module load (synchronous, safe).
GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

/** A `cancelled` result means the user dismissed the provider sheet — not an error. */
export type AuthActionResult = { error?: string; cancelled?: boolean; rateLimited?: boolean };

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  /** False until the first session lookup resolves. */
  initialized: boolean;
  signInWithApple: () => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<AuthActionResult>;
  sendMagicLink: (email: string) => Promise<AuthActionResult>;
  /** Redeem the `?code=` from the `mafk://auth/callback` deep link (PKCE). */
  exchangeMagicLinkCode: (code: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  /**
   * Permanently delete the account + all personal data (Apple 5.1.1(v) / Google
   * data-deletion). Calls the `delete-account` edge function, then clears the
   * local session. Resolves with `{ error }` on failure (nothing is destroyed).
   */
  deleteAccount: () => Promise<AuthActionResult>;
};

const [AuthContext, useAuth] = createStrictContext<AuthContextValue>('useAuth');

/**
 * Drop ALL cached + persisted data so the previous user's feed/profile is never
 * shown (or rehydrated from disk) to whoever signs in next on this device.
 * `clear()` empties memory; `removeClient()` wipes the on-disk cache.
 */
function dropCachedData() {
  queryClient.clear();
  void persister.removeClient();
}

/** How long a start waits for the session check before trusting the stored session. */
const SESSION_WAIT_MS = 2500;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    let settled = false;
    const finish = (next: Session | null) => {
      if (settled) return;
      settled = true;
      setSession(next);
      setInitialized(true);
    };

    // Seed from the persisted session, then keep in sync with auth changes
    // (sign-in/out, token refresh) for the rest of the app's lifetime.
    //
    // "No session" is not yet "signed out": without signal an expired token can't be
    // renewed, which reports none while the session is still stored. It also takes
    // almost 30 s to give up, or for ever on a hanging network, so don't hold the
    // splash for it.
    void supabase.auth
      .getSession()
      .then(({ data }) => finish(data.session ?? readStoredSession()))
      .catch(() => finish(readStoredSession()));
    const timeout = setTimeout(() => finish(readStoredSession()), SESSION_WAIT_MS);

    const { data: listener } = supabase.auth.onAuthStateChange((event, authSession) => {
      const nextSession = authSession ?? (event === 'SIGNED_OUT' ? null : readStoredSession());
      // The feed filter lives outside React, so it would pass to the next member.
      // Reset here to also cover a session that ends without `signOut`.
      if (!nextSession) setFeedFilter(EMPTY_FILTER);
      // Only when the session is really over. An expired one that can't be renewed
      // without signal arrives as INITIAL_SESSION with none, and comes back later.
      if (event === 'SIGNED_OUT') dropCachedData();
      settled = true;
      setSession(nextSession);
      setInitialized(true);
    });

    return () => {
      settled = true;
      clearTimeout(timeout);
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInWithApple = useCallback(async (): Promise<AuthActionResult> => {
    try {
      // Apple binds the identity token to a nonce: send Apple the SHA-256 *hash*
      // and Supabase the *raw* nonce; Supabase checks they correspond. Stops a
      // captured token being replayed.
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce,
      );
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });
      if (!credential.identityToken) return { error: sv.login.errors.appleFailed };
      // Apple returns the user's name only on the FIRST authorization. Capture it
      // now — *before* the session flips — so first-run onboarding can create the
      // profile from it instead of re-asking (App Store Guideline 4 forbids that).
      setPendingDisplayName(
        composeDisplayName([
          credential.fullName?.givenName,
          credential.fullName?.familyName,
        ]),
      );
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce: rawNonce,
      });
      if (error) {
        setPendingDisplayName(null);
        return { error: error.message };
      }
      return {};
    } catch (e) {
      setPendingDisplayName(null);
      if (
        e instanceof Error &&
        (e as { code?: string }).code === 'ERR_REQUEST_CANCELED'
      ) {
        return { cancelled: true };
      }
      return { error: sv.login.errors.appleFailed };
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthActionResult> => {
    if (!GOOGLE_WEB_CLIENT_ID) return { error: sv.login.errors.googleFailed };
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      if (response.type === 'cancelled') return { cancelled: true };
      const idToken = response.data?.idToken;
      if (!idToken) return { error: sv.login.errors.googleFailed };
      // Pre-fill the profile name from Google so first-run onboarding doesn't
      // re-ask for something we already have (mirrors the Apple flow above).
      const googleUser = response.data?.user;
      setPendingDisplayName(
        composeDisplayName([googleUser?.name]) ??
          composeDisplayName([googleUser?.givenName, googleUser?.familyName]),
      );
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });
      if (error) {
        setPendingDisplayName(null);
        return { error: error.message };
      }
      return {};
    } catch (e) {
      setPendingDisplayName(null);
      if (isErrorWithCode(e) && e.code === statusCodes.SIGN_IN_CANCELLED) {
        return { cancelled: true };
      }
      return { error: sv.login.errors.googleFailed };
    }
  }, []);

  const sendMagicLink = useCallback(async (email: string): Promise<AuthActionResult> => {
    const parsed = emailInput.safeParse({ email });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? sv.login.errors.invalidEmail };
    }
    // The link redirects to `mafk://auth/callback?code=…`, redeemed by the
    // `auth/callback` route. PKCE (set on the client) keys the verifier to this
    // device, so the link must be opened here.
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data.email,
      options: { emailRedirectTo: Linking.createURL('/auth/callback') },
    });
    return error ? magicLinkFailure(error) : {};
  }, []);

  const exchangeMagicLinkCode = useCallback(async (code: string): Promise<AuthActionResult> => {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // On success the auth listener flips the session and the gate routes us in.
    return { error: error ? sv.login.errors.callbackFailed : undefined };
  }, []);

  const signOut = useCallback(async () => {
    // Drop any provider name captured but not yet consumed, so it can't leak
    // into the next account's first-run onboarding on this device.
    setPendingDisplayName(null);
    // Stop this device receiving club alerts for the account being signed out —
    // best-effort, and BEFORE clearing the session (the owner-scoped RLS delete
    // needs the user's auth).
    await stopPushRegistration();
    await unregisterCurrentDeviceToken().catch(() => {});
    // This device only. The default scope also signs out the member's other devices,
    // and offline it fails and leaves the session in place; `local` removes it whether
    // or not the server answers. The SIGNED_OUT listener drops the cached data.
    await supabase.auth.signOut({ scope: 'local' });
    // Best-effort: also clear the native Google session so the account picker
    // reappears next time instead of silently reusing the last account.
    try {
      await GoogleSignin.signOut();
    } catch {
      // No Google session (signed in via Apple/email) — nothing to clear.
    }
  }, []);

  const deleteAccount = useCallback(async (): Promise<AuthActionResult> => {
    // Best-effort: stop this device receiving alerts BEFORE the account (and its
    // owner-scoped RLS rights) is gone.
    await unregisterCurrentDeviceToken().catch(() => {});
    // The edge function reads the user id from the forwarded JWT and deletes all
    // personal data + the auth user with the service role. A non-2xx surfaces as
    // `error` and nothing local is cleared, so the user stays signed in.
    const { error } = await supabase.functions.invoke('delete-account');
    if (error) {
      // The deletion can have gone through with only its answer lost, and every retry
      // would then be refused. Ask whether the account still exists first.
      const { error: userError } = await supabase.auth.getUser();
      if (userError?.code !== 'user_not_found') return { error: sv.profile.deleteAccount.failed };
    }
    await stopPushRegistration();
    // Account is gone. Clear the now-orphaned local session (local scope — the
    // server token is already invalid) + all cached/persisted data; the auth
    // listener then routes back to sign-in.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    dropCachedData();
    try {
      await GoogleSignin.signOut();
    } catch {
      // No native Google session — nothing to clear.
    }
    return {};
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      initialized,
      signInWithApple,
      signInWithGoogle,
      sendMagicLink,
      exchangeMagicLinkCode,
      signOut,
      deleteAccount,
    }),
    [
      session,
      initialized,
      signInWithApple,
      signInWithGoogle,
      sendMagicLink,
      exchangeMagicLinkCode,
      signOut,
      deleteAccount,
    ],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export { useAuth };
