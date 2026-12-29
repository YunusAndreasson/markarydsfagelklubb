import { describe, expect, it, vi } from 'vitest'

import { AuthProvider } from './use-auth'

import { EMPTY_FILTER } from '@/lib/feed-filter'
import { setFeedFilter } from '@/lib/feed-filter-store'

const auth = vi.hoisted(() => ({
  emit: (_event: string, _session: object | null) => {},
}))
const filter = vi.hoisted(() => ({ current: null as unknown }))
const cache = vi.hoisted(() => ({ clear: vi.fn(), removeClient: vi.fn() }))

// The provider runs without a renderer: effects run at once, state goes nowhere.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useCallback: (fn: unknown) => fn,
  useEffect: (effect: () => void) => void effect(),
  useMemo: (make: () => unknown) => make(),
  useState: (initial: unknown) => [initial, () => {}],
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: () => new Promise(() => {}),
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
  GoogleSignin: { configure: () => {} },
}))
vi.mock('expo-apple-authentication', () => ({}))
vi.mock('expo-crypto', () => ({}))
vi.mock('expo-linking', () => ({}))
vi.mock('@/lib/query-client', () => ({
  queryClient: { clear: cache.clear },
  persister: { removeClient: cache.removeClient },
}))
vi.mock('@/lib/push-registration', () => ({}))
vi.mock('@/lib/query/push-tokens', () => ({}))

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
})
