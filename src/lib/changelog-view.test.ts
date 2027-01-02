import { describe, expect, it } from 'vitest';

import { changelogFor } from '@/lib/changelog-view';

const entries = [
  { ios: '3.0.0', android: '3.0.1', date: '2027-01-02', notes: { sv: ['Tre'] } },
  { ios: null, android: '2.0.0', date: '2026-12-20', notes: { sv: ['Två'] } },
  { ios: '1.0.0', android: null, date: '2026-11', notes: { sv: ['Ett'] } },
];

describe('changelogFor', () => {
  it('shows the platform version, newest first, and skips releases the platform never got', () => {
    expect(changelogFor(entries, 'ios')).toEqual([
      { version: '3.0.0', month: 'januari 2027', notes: ['Tre'] },
      { version: '1.0.0', month: 'november 2026', notes: ['Ett'] },
    ]);
    expect(changelogFor(entries, 'android').map((e) => e.version)).toEqual(['3.0.1', '2.0.0']);
  });
});
