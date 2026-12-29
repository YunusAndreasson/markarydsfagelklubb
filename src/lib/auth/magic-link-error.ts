import { sv } from '@/lib/i18n/sv';

/** Auth exposes status/code, but not a trustworthy quota-reset deadline. */
export function magicLinkFailure(error: unknown): { error: string } {
  const value = error as { status?: number; code?: string } | null;
  return value?.status === 429 || value?.code === 'over_email_send_rate_limit' || value?.code === 'over_request_rate_limit'
    ? { error: sv.login.errors.rateLimited }
    : { error: sv.login.errors.sendFailed };
}

/** Supabase's codes for a link that can't be redeemed: only a new one helps. */
const UNUSABLE_LINK_CODES = new Set([
  // Too old, or already used.
  'otp_expired',
  'flow_state_expired',
  'flow_state_not_found',
  // Asked for on another device, or replaced by a newer link.
  'bad_code_verifier',
  'pkce_code_verifier_not_found',
]);

/** Why a sign-in link didn't sign the member in, from the code on the link or the exchange. */
export function signInLinkError(code: string | undefined): string {
  return code !== undefined && UNUSABLE_LINK_CODES.has(code)
    ? sv.login.errors.verifyFailed
    : sv.login.errors.callbackFailed;
}
