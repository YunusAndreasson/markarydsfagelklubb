import { describe, expect, it, vi } from 'vitest'
import { ACTIVITIES, LEGACY_ACTIVITIES } from '@/lib/validation/observation'
import { activityLabel, resetDateFormatters, sv } from './sv'

describe('activityLabel', () => {
  it('resolves a known activity to its Swedish label', () => {
    expect(activityLabel('rastande')).toBe('Rastande')
  })

  it('resolves legacy keys kept for historical observations', () => {
    expect(activityLabel('spelande')).toBe(sv.observation.activity.spelande)
  })

  // Regression: `observations.activity` is free text + a CHECK constraint on the
  // SHARED database, so values are added server-side while older builds are still
  // installed. A direct `sv.observation.activity[x]` lookup returned `undefined`
  // for such a value, and the filter sheet sorts on the label — the resulting
  // `undefined.localeCompare(...)` threw mid-render and killed the app on the feed
  // screen for every Android user the day `svårsedd` was first reported.
  it('never returns undefined for an activity the build predates', () => {
    const label = activityLabel('enHeltNyAktivitet')
    expect(label).toBe('enHeltNyAktivitet')
    expect(() => label.localeCompare('Rastande', 'sv')).not.toThrow()
  })

  // The other direction from the regression above: `activityLabel` protects us
  // from values the build PREDATES, but the picker still does a direct
  // `sv.observation.activity[value]` lookup over ACTIVITIES (picker/activity.tsx)
  // and sorts on the result. An enum value shipped without a label would be
  // `undefined` there and throw on `.localeCompare` in THIS build — so the enum
  // and the label map have to move together.
  it('has a Swedish label for every activity the picker can show', () => {
    const labels: Record<string, string | undefined> = sv.observation.activity
    const missing = [...ACTIVITIES, ...LEGACY_ACTIVITIES].filter((a) => !labels[a])
    expect(missing).toEqual([])
  })
})

describe('Swedish date formatting', () => {
  it.each([
    ['just after midnight', new Date(2026, 10, 15, 0, 5), 'sön 15 nov.', 'Idag 00:05'],
    ['just before midnight', new Date(2026, 10, 14, 23, 59), 'lör 14 nov.', 'Igår 23:59'],
    ['earlier this year', new Date(2026, 9, 25, 2, 30), 'sön 25 okt.', 'sön 25 okt. 02:30'],
    ['another year', new Date(2024, 1, 29, 9, 35), 'tors 29 feb.', '29 feb. 2024 09:35'],
  ])('writes %s the Swedish way', (_when, date, weekday, friendly) => {
    const now = new Date(2026, 10, 15, 12)
    expect(sv.feed.lastUpdated(date)).toBe(`Senast uppdaterat: ${weekday} ${friendly.slice(-5)}`)
    expect(sv.observation.timeFriendly(date, now)).toBe(friendly)
  })

  it('calls the previous calendar day Igår when the clocks change and at New Year', () => {
    const friendly = (date: string, now: string) =>
      sv.observation.timeFriendly(new Date(date), new Date(now))
    // 23 hours long: 24 hours before 00:30 on Monday is Saturday.
    expect(friendly('2026-03-29T12:00+02:00', '2026-03-30T00:30+02:00')).toBe('Igår 12:00')
    expect(friendly('2026-03-28T12:00+01:00', '2026-03-30T00:30+02:00')).toBe('lör 28 mars 12:00')
    // 25 hours long: 24 hours before 23:30 on Sunday is still Sunday.
    expect(friendly('2026-10-24T12:00+02:00', '2026-10-25T23:30+01:00')).toBe('Igår 12:00')
    expect(friendly('2025-12-31T23:59+01:00', '2026-01-01T12:00+01:00')).toBe('Igår 23:59')
  })

  it('recreates cached formats after the device timezone changes', () => {
    const DateTimeFormat = Intl.DateTimeFormat
    let timezone = 'Europe/Stockholm'
    // Vitest workers do not all respond to process.env.TZ changes. Model the
    // OS default at construction, while using real Intl formatting in each zone.
    const constructor = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locales, options) {
      return new DateTimeFormat(locales, { ...options, timeZone: timezone })
    })
    try {
      resetDateFormatters()
      const date = new Date('2026-11-15T12:00:00Z')
      const timeOptions = { hour: '2-digit', minute: '2-digit' } as const
      const stockholmTime = new DateTimeFormat('sv-SE', { ...timeOptions, timeZone: timezone }).format(date)
      expect(sv.observation.timeFriendly(date, date)).toBe(`Idag ${stockholmTime}`)
      timezone = 'America/New_York'
      const newYorkTime = new DateTimeFormat('sv-SE', { ...timeOptions, timeZone: timezone }).format(date)
      expect(newYorkTime).not.toBe(stockholmTime)
      expect(sv.observation.timeFriendly(date, date)).toBe(`Idag ${stockholmTime}`)
      expect(constructor).toHaveBeenCalledOnce()

      resetDateFormatters()
      expect(sv.observation.timeFriendly(date, date)).toBe(`Idag ${newYorkTime}`)
      expect(constructor).toHaveBeenCalledTimes(2)
      const newYorkDay = new DateTimeFormat('sv-SE', {
        weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone,
      }).format(date)
      expect(sv.observation.timeFriendly(date, new Date('2026-11-18T12:00:00Z'))).toBe(`${newYorkDay} ${newYorkTime}`)
    } finally {
      constructor.mockRestore()
      resetDateFormatters()
    }
  })

  it('retains the previous nonthrowing behavior for invalid dates', () => {
    const date = new Date(NaN)
    const invalid = date.toLocaleString('sv-SE')
    expect(sv.feed.lastUpdated(date)).toBe(`Senast uppdaterat: ${invalid}`)
    expect(sv.observation.timeFriendly(date)).toBe(`${invalid} ${invalid}`)
  })
})
