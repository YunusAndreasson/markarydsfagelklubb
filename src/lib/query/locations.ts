import { queryOptions } from '@tanstack/react-query';

import { LOKAL_RADIUS_M, nearestLocationWithin } from '@/lib/lokal-proximity';
import { queryKeys } from '@/lib/query/keys';
import { queryClient } from '@/lib/query-client';
import { catalogQueryPolicy, reportQueryPolicy } from '@/lib/query-policy';
import { sinceIso } from '@/lib/query/observations';
import { supabase } from '@/lib/supabase';

export type Location = {
  id: number;
  name: string;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** A lokal known to have coordinates — a candidate for GPS snapping. */
export type LocatedLocation = Location & { latitude: number; longitude: number };

export { LOKAL_RADIUS_M, nearestLocationWithin } from '@/lib/lokal-proximity';

/**
 * All saved locations, A–Ö.
 *
 * Sorted client-side with the Swedish collator, NOT by the database. The shared
 * Postgres runs `en_US.UTF-8`, which treats å/ä/ö as accented a/a/o and files
 * them among the A- and O-words — so the register opened with "Åmot" and
 * "Ängabäck" wedged between Alandsköp and Boalt, while the real end of the
 * Swedish alphabet sat empty. Every other list in the app already collates with
 * `localeCompare(…, 'sv')`; this one just never did, so the picker and the
 * Lokaler map disagreed about the order of the same names.
 */
async function listLocations(): Promise<Location[]> {
  const { data, error } = await supabase
    .from('locations')
    .select('id,name,description,latitude,longitude');
  if (error) throw error;
  return (data ?? [])
    .map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      latitude: row.latitude,
      longitude: row.longitude,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

export function locationsQueryOptions() {
  return queryOptions({ ...catalogQueryPolicy, queryKey: queryKeys.locations, queryFn: listLocations });
}

/** Rolling window for "does this lokal have current activity?" (matches the feed). */
const ACTIVITY_WINDOW_DAYS = 14;

/**
 * Observation count per lokal over the last 14 days. Drives the Lokaler map's
 * active-vs-quiet pin colour and the peek sheet's "N obs senaste 14 dagarna".
 *
 * An observation counts toward a lokal when it either names it (`location_id`)
 * OR was pinned within {@link LOKAL_RADIUS_M} of it. That second clause is the
 * whole point: members overwhelmingly report by dropping a pin — 104 of 121
 * observations carry coordinates and no `location_id` — so counting only named
 * reports left the map showing ONE active pin out of 61 despite 49 observations
 * in the window. Attributing by proximity as well takes that to 18 observations
 * across 5 lokaler, which is what the map is actually trying to say.
 *
 * Proximity is resolved client-side: 61 lokaler × a two-week window is a trivial
 * loop, and it keeps the rule identical to the one the report picker applies.
 */
export async function listLocationActivity(): Promise<Record<number, number>> {
  const [locations, obsRes] = await Promise.all([
    queryClient.query(locationsQueryOptions()),
    supabase
      .from('observations')
      .select('location_id,latitude,longitude')
      .gte('observed_at', sinceIso(ACTIVITY_WINDOW_DAYS)),
  ]);
  if (obsRes.error) throw obsRes.error;
  const counts: Record<number, number> = {};
  const bump = (id: number) => {
    counts[id] = (counts[id] ?? 0) + 1;
  };

  for (const row of obsRes.data ?? []) {
    if (row.location_id != null) {
      bump(row.location_id);
      continue;
    }
    if (row.latitude == null || row.longitude == null) continue;
    const near = nearestLocationWithin(row.latitude, row.longitude, locations, LOKAL_RADIUS_M);
    if (near) bump(near.id);
  }
  return counts;
}

export function locationActivityQueryOptions() {
  return queryOptions({
    ...reportQueryPolicy,
    queryKey: queryKeys.locationsActivity,
    queryFn: listLocationActivity,
    staleTime: 5 * 60 * 1000,
  });
}

/** Reports change activity, not the location register itself. The exact key keeps
 * a successful report from triggering another catalog fetch. */
export function invalidateLocationSummaries(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: queryKeys.locationsActivity, exact: true });
}
