import { sv } from '@/lib/i18n/sv';

/** One release as `changelog.json` holds it, newest first. The file is written by the release
 *  script, never by hand. */
export type ChangelogEntry = {
  ios: string | null;
  android: string | null;
  /** `YYYY-MM-DD`, or `YYYY-MM` where the day is not known. */
  date: string;
  notes: { sv: string[] };
};

/** What the changelog screen lists on one platform: a release that never reached it is left out. */
export function changelogFor(entries: readonly ChangelogEntry[], platform: string) {
  return entries.flatMap((entry) => {
    const version = platform === 'ios' ? entry.ios : entry.android;
    if (version === null) return [];
    const [year, month] = entry.date.split('-').map(Number) as [number, number];
    return [{ version, month: sv.changelog.month(new Date(year, month - 1, 1)), notes: entry.notes.sv }];
  });
}
