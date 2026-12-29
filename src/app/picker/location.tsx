/**
 * Plats-väljaren, as a native sheet (`presentation: 'formSheet'` in the root
 * layout; title in the native header). Built on the app's `Screen` scroller so the
 * list insets below the header and fills the sheet (no black gap on expand). Reads
 * like the other pickers — the saved lokaler plus two pinned actions:
 *   • "Använd min position" — GPS, then confirm on the map,
 *   • "Välj på karta" — tap/drag a point on the map.
 * Precise placement is a full-screen opaque `Modal`. The chosen `LocationValue`
 * goes back to the report form via the picker bridge. Location is required.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Button } from '@/components/button';
import { FloatingIconButton } from '@/components/floating-control';
import { CLOSE, Icon, LOCATION, MY_LOCATION, type IconName } from '@/components/icon';
import { Map } from '@/components/map';
import { PressableScale } from '@/components/pressable-scale';
import { Screen } from '@/components/screen';
import { SelectRow } from '@/components/select-row';
import { SearchField } from '@/components/search-field';
import { SheetTitle } from '@/components/sheet-title';
import { SkeletonSelectRow } from '@/components/skeleton';
import { ErrorBlock, StateBlock } from '@/components/state-block';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { sharedStyles } from '@/constants/shared-styles';
import { SurfaceRadius } from '@/constants/surface';
import { IconSize, Spacing } from '@/constants/theme';
import { useDelayedFlag } from '@/hooks/use-delayed-flag';
import { useTheme } from '@/hooks/use-theme';
import { getCurrentPosition, watchGeoPermission } from '@/lib/geo';
import { hapticSelect } from '@/lib/haptics';
import { sv } from '@/lib/i18n/sv';
import { usePickerResult } from '@/lib/picker-bridge';
import { foldSearch } from '@/lib/search';
import {
  LOKAL_RADIUS_M,
  locationsQueryOptions,
  nearestLocationWithin,
  type Location,
  type LocatedLocation,
} from '@/lib/query/locations';
import { type LocationValue } from '@/components/location-picker';

const MARKARYD = { latitude: 56.46, longitude: 13.6 };

export default function LocationPickerSheet() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { currentId } = useLocalSearchParams<{ currentId?: string }>();
  const selectedId = currentId != null ? Number(currentId) : null;
  const choose = usePickerResult<LocationValue>();

  const [mapOpen, setMapOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [point, setPoint] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(
    null,
  );
  // A named lokal near the current GPS point (within LOKAL_RADIUS_M) — the snap
  // suggestion. Only ever set from a GPS fix; a manual map pick clears it (a
  // deliberate point placement shouldn't be second-guessed).
  const [nearby, setNearby] = useState<LocatedLocation | null>(null);
  const [recenter, setRecenter] = useState<{ latitude: number; longitude: number; token: number }>();
  const tokenRef = useRef(0);

  // Access can be given in Settings while the notice is up; read it on return.
  useEffect(() => {
    if (!blocked) return;
    return watchGeoPermission((permission) => {
      if (permission === 'granted') setBlocked(false);
    });
  }, [blocked]);

  const locationsQuery = useQuery(locationsQueryOptions());
  // ~60 lokaler, fetched once per session — a first-open-only placeholder.
  const showSkeleton = useDelayedFlag(locationsQuery.isPending);
  const locations = useMemo(() => locationsQuery.data ?? [], [locationsQuery.data]);

  // The lokal register runs to ~60 names in one alphabetical scroll. Both other
  // long lists in the app — the species picker and the Lokaler map — answer that
  // with the native header search bar, so this sheet gets the same one instead
  // of asking the reporter to scan (recognition over recall, and consistency).
  // No `useDeferredValue` (unlike those two): a plain substring scan over ~60
  // names with no sort costs nothing per keystroke.
  const [query, setQuery] = useState('');
  const handleSearch = useCallback(
    (e: { nativeEvent: { text: string } }) => setQuery(e.nativeEvent.text),
    [],
  );
  // Folded, so "angaback" finds Ängabäck (see `lib/search`). Lokal names are
  // even more diacritic-heavy than the species list — Åmot, Ängabäck, Hyltesjön.
  const needle = foldSearch(query.trim());
  const filtered = useMemo(
    () => (needle ? locations.filter((l) => foldSearch(l.name).includes(needle)) : locations),
    [locations, needle],
  );

  function recenterTo(latitude: number, longitude: number) {
    tokenRef.current += 1;
    setRecenter({ latitude, longitude, token: tokenRef.current });
  }

  function handlePick(latitude: number, longitude: number) {
    hapticSelect();
    setPoint({ latitude, longitude });
    // A hand-placed point is intentional — drop any GPS snap suggestion.
    setNearby(null);
    // …and the failed-GPS message, which was about a fix we no longer need. It
    // used to survive the recovery and sit under the map contradicting the point
    // now sitting on it: "Kunde inte hämta din position" over a placed pin.
    setErrorMsg(null);
  }

  // No haptic here: both callers already tick — `SelectRow` fires the select
  // haptic, and the "använd <lokal>" Button its own press haptic.
  function pickLocation(loc: Location) {
    choose({
      kind: 'saved',
      id: loc.id,
      name: loc.name,
      latitude: loc.latitude ?? undefined,
      longitude: loc.longitude ?? undefined,
    });
  }

  function openMap(withGps: boolean) {
    setMapOpen(true);
    setNearby(null); // fresh each open; a GPS fix re-derives it below
    if (withGps) void requestMyPosition();
  }

  async function requestMyPosition() {
    setPending(true);
    try {
      const res = await getCurrentPosition();
      if (!res.ok) {
        setBlocked(res.denied);
        setErrorMsg(res.denied ? null : res.error);
        return;
      }
      setBlocked(false);
      setErrorMsg(null);
      setPoint({
        latitude: res.position.latitude,
        longitude: res.position.longitude,
        accuracy: res.position.accuracy,
      });
      // Snap: if we're standing at a named lokal, offer it instead of raw coords.
      setNearby(
        nearestLocationWithin(
          res.position.latitude,
          res.position.longitude,
          locations,
          LOKAL_RADIUS_M,
        ),
      );
      recenterTo(res.position.latitude, res.position.longitude);
    } finally {
      setPending(false);
    }
  }

  function confirmPoint() {
    if (!point) {
      setMapOpen(false);
      return;
    }
    choose({ kind: 'coords', latitude: point.latitude, longitude: point.longitude, accuracy: point.accuracy });
  }

  const markers = point ? [{ id: 'pick', latitude: point.latitude, longitude: point.longitude }] : [];
  const hint = point ? sv.observation.locationDragHint : sv.observation.locationPickHint;

  return (
    <>
      {/* Native search bar in the sheet header — same treatment as the species
          picker (pinned, and it insets the scroller below it). */}
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: sv.locations.searchPlaceholder,
            onChangeText: handleSearch,
            autoCapitalize: 'none',
            hideWhenScrolling: false,
          },
        }}
      />
      <Screen contentContainerStyle={styles.content}>
        <SheetTitle title={sv.observation.locationLabel} />
        {/* Android has no sheet header, so the native bar above never renders
            there — this is the same search, in the content. No-op on iOS. */}
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={sv.locations.searchPlaceholder}
        />

        {/* Pinned map actions — "min position" first, then the manual map pick.
            Deliberately NOT hidden while searching: pin drops are how most
            reports are actually placed, so a search that matches nothing must
            never leave the reporter without a way to set a location. */}
        <SheetAction icon={MY_LOCATION} label={sv.observation.locationCurrent} onPress={() => openMap(true)} />
        <SheetAction icon={LOCATION} label={sv.observation.locationMapPick} onPress={() => openMap(false)} />

        {showSkeleton ? (
          <View style={styles.loadingRows}>
            {[0, 1, 2, 3].map((n) => (
              <SkeletonSelectRow key={n} index={n} />
            ))}
          </View>
        ) : locationsQuery.isPending ? null : locationsQuery.isError && !locationsQuery.data ? (
          /* A failed register fetch used to render NOTHING here — the sheet showed
             the two map actions and then blank space, which is exactly what an
             empty club register looks like. The reporter had no way to tell "we
             couldn't reach the server" from "there are no lokaler", and no retry.
             Every other list in the app answers this with `ErrorBlock`. */
          <View style={styles.listState}>
            <ErrorBlock
              error={locationsQuery.error}
              onRetry={() => void locationsQuery.refetch()}
              retrying={locationsQuery.isFetching}
            />
          </View>
        ) : locations.length === 0 ? (
          /* Genuinely empty register — say so, rather than trailing off into
             blank space below the two map actions. */
          <View style={styles.listState}>
            <StateBlock icon={LOCATION} title={sv.locations.empty} />
          </View>
        ) : (
          <>
            <ThemedText type="smallBold" themeColor="mutedForeground" style={styles.listHeader}>
              {sv.observation.locationListHeader}
            </ThemedText>
            {filtered.length > 0 ? (
              filtered.map((loc) => (
                <SelectRow
                  key={loc.id}
                  label={loc.name}
                  selected={selectedId === loc.id}
                  onPress={() => pickLocation(loc)}
                />
              ))
            ) : (
              <ThemedText type="small" themeColor="mutedForeground" style={styles.searchEmpty}>
                {sv.locations.searchEmpty}
              </ThemedText>
            )}
          </>
        )}
      </Screen>

      {/* Full-screen map — the precise placement canvas (opaque Modal). */}
      <Modal
        visible={mapOpen}
        animationType="slide"
        onRequestClose={() => setMapOpen(false)}
        statusBarTranslucent
      >
        <ThemedView style={styles.full}>
          {mapOpen ? (
            <Map
              markers={markers}
              center={point ?? MARKARYD}
              zoom={point ? 15 : 11}
              markerDraggable
              onPick={handlePick}
              recenter={recenter}
              style={styles.fullMap}
            />
          ) : null}

          {/* Same as the Lokaler map: the tiles run up behind the status bar and
              the OS glyphs are coloured for the app's theme, not for a map — so
              force dark glyphs rather than covering the tiles with a band. Only
              while the Modal is up, so the app's own status-bar style returns on
              close (the photo viewer does the same in reverse). */}
          {mapOpen ? <StatusBar style="dark" /> : null}

          <FloatingIconButton
            icon={CLOSE}
            accessibilityLabel={sv.common.close}
            onPress={() => setMapOpen(false)}
            style={[styles.close, { top: insets.top + Spacing.two }]}
          />

          <View style={[styles.fullBottom, { bottom: insets.bottom + Spacing.three }]}>
            <View style={[styles.hintPill, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <ThemedText type="small" themeColor="mutedForeground">
                {hint}
              </ThemedText>
              {point && point.accuracy != null ? (
                <ThemedText type="small" themeColor="mutedForeground">
                  {sv.observation.locationAccuracy(point.accuracy)}
                </ThemedText>
              ) : null}
            </View>

            {/* Snap suggestion — tint-bordered so it reads as an offer, not chrome. */}
            {nearby ? (
              <View style={[styles.suggestion, { backgroundColor: theme.card, borderColor: theme.tint }]}>
                <Icon name={LOCATION} size={IconSize.control} color={theme.tint} />
                <ThemedText type="smallBold" themeColor="foreground" style={sharedStyles.flex} numberOfLines={2}>
                  {sv.observation.locationNearby(nearby.name)}
                </ThemedText>
              </View>
            ) : null}

            {blocked ? (
              <View style={[styles.blocked, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Icon name={LOCATION} size={IconSize.control} color={theme.mutedForeground} />
                <View style={styles.blockedBody}>
                  <ThemedText type="small" themeColor="mutedForeground">
                    {sv.observation.locationBlockedHelpNative}
                  </ThemedText>
                  <PressableScale
                    variant="link"
                    onPress={() => void Linking.openSettings()}
                    accessibilityRole="button"
                  >
                    <ThemedText type="smallBold" themeColor="tint">
                      {sv.profile.location.openSettings}
                    </ThemedText>
                  </PressableScale>
                </View>
              </View>
            ) : errorMsg ? (
              <View style={[styles.hintPill, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <ThemedText type="small" themeColor="destructive">
                  {errorMsg}
                </ThemedText>
              </View>
            ) : null}

            {nearby ? (
              // Standing at a named lokal → default to it, but keep the exact
              // point one tap away.
              <>
                <Button
                  title={sv.observation.locationUseNearby(nearby.name)}
                  onPress={() => pickLocation(nearby)}
                />
                <Button
                  title={sv.observation.locationUseExact}
                  variant="secondary"
                  onPress={confirmPoint}
                />
              </>
            ) : (
              <>
                <Button
                  title={sv.observation.locationCurrent}
                  variant="secondary"
                  loading={pending}
                  onPress={() => void requestMyPosition()}
                />
                {/* Dead until a point exists. It used to look armed and then
                    just close the map, silently returning nothing — a primary
                    button that lied about what it would do. Disabled, the hint
                    above ("tryck på kartan…") is what's left to act on. */}
                <Button title={sv.common.done} onPress={confirmPoint} disabled={!point} />
              </>
            )}
          </View>
        </ThemedView>
      </Modal>
    </>
  );
}

/** A pinned action row (min position / pick on map). */
function SheetAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <PressableScale
      variant="row"
      haptic="select"
      onPress={onPress}
      style={[styles.action, { borderColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} size={IconSize.action} color={theme.foreground} />
      <ThemedText type="default">{label}</ThemedText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  // Matches the horizontal inset: the search field leads the content on Android
  // (no sheet header there), so it needs the same breathing room off the sheet's
  // rounded top edge that the species picker's does.
  content: { gap: Spacing.one, paddingTop: Spacing.three },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: SurfaceRadius.md,
    minHeight: 56,
  },
  loadingRows: { gap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three },
  // Breathing room around the error / empty card so it doesn't butt against the
  // pinned map actions above it.
  listState: { paddingTop: Spacing.two },
  listHeader: { paddingHorizontal: Spacing.one, paddingTop: Spacing.two },
  searchEmpty: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.three },
  full: { flex: 1 },
  fullMap: { flex: 1, height: '100%' },
  close: { right: Spacing.three },
  fullBottom: { position: 'absolute', left: Spacing.three, right: Spacing.three, gap: Spacing.two },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: SurfaceRadius.md,
    borderWidth: 1,
  },
  hintPill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: SurfaceRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.half,
  },
  blocked: {
    flexDirection: 'row',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: SurfaceRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  blockedBody: { flex: 1, gap: Spacing.one, alignItems: 'flex-start' },
});
