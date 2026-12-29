import { AuthApiError, AuthPKCECodeVerifierMissingError, AuthRetryableFetchError } from '@supabase/supabase-js'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from './use-auth'

import { EMPTY_FILTER } from '@/lib/feed-filter'
import { setFeedFilter } from '@/lib/feed-filter-store'
import { sv } from '@/lib/i18n/sv'

const auth = vi.hoisted(() => ({
  emit: (_event: string, _session: object | null) => {},
  getSession: (): Promise<unknown> => new Promise(() => {}),
  stored: null as object | null,
  signOut: vi.fn(async () => ({ error: null })),
  getUser: vi.fn(),
  exchange: vi.fn(),
  invoke: vi.fn(),
}))
const setState = vi.hoisted(() => vi.fn())
const filter = vi.hoisted(() => ({ current: null as unknown }))
const cache = vi.hoisted(() => ({ clear: vi.fn(), removeClient: vi.fn() }))

// The provider runs without a renderer: effects run at once, state goes nowhere.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useCallback: (fn: unknown) => fn,
  useEffect: (effect: () => void) => void effect(),
  useMemo: (make: () => unknown) => make(),
  useState: (initial: unknown) => [initial, setState],
}))
vi.mock('@/lib/supabase', () => ({
  readStoredSession: () => auth.stored,
  supabase: {
    functions: { invoke: auth.invoke },
    auth: {
      signOut: auth.signOut,
      getUser: auth.getUser,
      exchangeCodeForSession: auth.exchange,
      getSession: () => auth.getSession(),
      onAuthStateChange: (listener: typeof auth.emit) => {
        auth.emit = listener
        return { data: { subscription: { unsubscribe: () => {} } } }
      },
    },
  },
}))
vi.mock('@/lib/feed-filter-store', () => ({
  setFeedFilter: (next: unknown) => {
    filter.current = next
  },
}))
vi.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: () => {}, signOut: async () => {} },
}))
vi.mock('expo-apple-authentication', () => ({}))
vi.mock('expo-crypto', () => ({}))
vi.mock('expo-linking', () => ({}))
vi.mock('@/lib/query-client', () => ({
  queryClient: { clear: cache.clear },
  persister: { removeClient: cache.removeClient },
}))
vi.mock('@/lib/push-registration', () => ({ stopPushRegistration: async () => {} }))
vi.mock('@/lib/query/push-tokens', () => ({ unregisterCurrentDeviceToken: async () => {} }))

describe('AuthProvider', () => {
  it('drops the feed filter when the session ends by itself', () => {
    const mine = { ...EMPTY_FILTER, onlyMine: true }
    AuthProvider({ children: null })
    setFeedFilter(mine)

    auth.emit('TOKEN_REFRESHED', { user: { id: 'a' } })
    expect(filter.current).toBe(mine)

    auth.emit('SIGNED_OUT', null)
    expect(filter.current).toBe(EMPTY_FILTER)
  })

  it('drops the cached lists when the session ends by itself, not when it only cannot be renewed', () => {
    AuthProvider({ children: null })
    cache.clear.mockClear()
    cache.removeClient.mockClear()

    auth.emit('INITIAL_SESSION', null)
    auth.emit('TOKEN_REFRESHED', { user: { id: 'a' } })
    expect(cache.clear).not.toHaveBeenCalled()

    auth.emit('SIGNED_OUT', null)
    expect(cache.clear).toHaveBeenCalledOnce()
    expect(cache.removeClient).toHaveBeenCalledOnce()
  })

  const member = { user: { id: 'a' } }
  type Value = {
    signOut: () => Promise<void>
    deleteAccount: () => Promise<{ error?: string }>
    exchangeMagicLinkCode: (code: string) => Promise<{ error?: string }>
  }
  const mount = () => (AuthProvider({ children: null }) as ReactElement<{ value: Value }>).props.value

  afterEach(() => {
    vi.useRealTimers()
    auth.stored = null
    auth.getSession = () => new Promise(() => {})
    setState.mockClear()
  })

  it('keeps a member signed in when an expired session cannot be renewed', async () => {
    auth.stored = member
    auth.getSession = async () => ({ data: { session: null } })
    mount()
    await vi.waitFor(() => expect(setState.mock.calls).toEqual([[member], [true]]))
    setState.mockClear()
    auth.emit('INITIAL_SESSION', null)
    expect(setState).toHaveBeenCalledWith(member)
    setState.mockClear()
    auth.emit('SIGNED_OUT', null)
    expect(setState).toHaveBeenCalledWith(null)
  })

  it('starts from the stored session when the check never answers', () => {
    vi.useFakeTimers()
    auth.stored = member
    mount()
    vi.advanceTimersByTime(2400)
    expect(setState).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(setState.mock.calls).toEqual([[member], [true]])
  })

  it('signs out this device only, which works without a connection', async () => {
    await mount().signOut()
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  })

  it('reports a deletion as failed only while the account still exists', async () => {
    auth.invoke.mockResolvedValue({ error: new Error('timed out') })
    auth.getUser.mockResolvedValueOnce({ error: null })
    expect((await mount().deleteAccount()).error).toBeTruthy()
    auth.getUser.mockResolvedValueOnce({ error: { code: 'user_not_found' } })
    expect(await mount().deleteAccount()).toEqual({})
  })

  it.each([
    new AuthApiError('invalid flow state, flow state has expired', 422, 'flow_state_expired'),
    new AuthApiError('invalid flow state, no valid flow state found', 404, 'flow_state_not_found'),
    new AuthApiError('code challenge does not match', 400, 'bad_code_verifier'),
    // Asked for on another device, or replaced by a newer link.
    new AuthPKCECodeVerifierMissingError(),
  ])('says that a sign-in link can not be used any more ($code)', async (error) => {
    auth.exchange.mockResolvedValueOnce({ error })
    expect((await mount().exchangeMagicLinkCode('code')).error).toBe(sv.login.errors.verifyFailed)
  })

  it('does not blame the link when the answer never came', async () => {
    auth.exchange.mockResolvedValueOnce({ error: new AuthRetryableFetchError('Network request failed', 0) })
    expect((await mount().exchangeMagicLinkCode('code')).error).toBe(sv.login.errors.callbackFailed)
    auth.exchange.mockResolvedValueOnce({ error: null })
    expect((await mount().exchangeMagicLinkCode('code')).error).toBeUndefined()
  })
})
