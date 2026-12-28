import { describe, expect, it, vi } from 'vitest'

import { requestPick, usePickerResult } from './picker-bridge'

const back = vi.hoisted(() => vi.fn())
vi.mock('expo-router', () => ({ router: { back } }))
// The hook runs without a renderer: one call is one mounted sheet.
vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: () => {},
  useRef: (current: unknown) => ({ current }),
}))

describe('usePickerResult', () => {
  it('leaves the form open when a row is tapped twice', async () => {
    const picked = requestPick<number>(() => {})
    const choose = usePickerResult<number>()

    choose(1)
    choose(2)

    await expect(picked).resolves.toBe(1)
    expect(back).toHaveBeenCalledTimes(1)
  })
})
