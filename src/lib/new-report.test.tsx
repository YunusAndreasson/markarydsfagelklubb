import { MutationObserver, onlineManager, type MutationObserverOptions } from '@tanstack/react-query';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import NewObservationScreen from '@/app/new';
import type { ObservationFormValue } from '@/components/observation-form';
import { sv } from '@/lib/i18n/sv';
import { queryClient } from '@/lib/query-client';
import { queryKeys } from '@/lib/query/keys';
import type { FeedObservation } from '@/lib/query/observations';

// The whole path from "Larma" to the club, with everything that could reach a
// backend replaced. The composer runs without a renderer: its form's `onSubmit`
// is called as the header button would.
const mocks = vi.hoisted(() => ({
  create: vi.fn(), alert: vi.fn(), place: vi.fn(), confirm: vi.fn(), toast: vi.fn(), back: vi.fn(),
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, () => {}],
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useMutation: (options: MutationObserverOptions<unknown, Error, unknown, unknown>) => {
    const observer = new MutationObserver(queryClient, options);
    observer.subscribe(() => {});
    return {
      isPending: false,
      mutate: (value: unknown, callbacks: object) => void observer.mutate(value, callbacks).catch(() => {}),
    };
  },
}));
vi.mock('expo-sqlite/localStorage/install', () => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  };
  return {};
});
vi.mock('expo-network', () => ({
  getNetworkStateAsync: () => new Promise(() => {}),
  addNetworkStateListener: () => ({ remove: () => {} }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'report-id' }));
vi.mock('expo-router', () => ({ router: { back: mocks.back }, Stack: { Screen: () => null } }));
vi.mock('@/components/header-button', () => ({
  HeaderButton: () => null, headerLeftAction: () => ({}), headerRightAction: () => ({}),
}));
vi.mock('@/components/header-dismiss-button', () => ({ HeaderDismissButton: () => null }));
vi.mock('@/components/screen', () => ({ Screen: () => null }));
vi.mock('@/components/observation-form', () => ({ ObservationForm: () => null, formToInput: (v: unknown) => v }));
vi.mock('@/components/toast', () => ({ showToast: mocks.toast }));
vi.mock('@/hooks/use-theme', () => ({ useTheme: () => ({}) }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { id: 'member' } }) }));
vi.mock('@/hooks/use-discard-guard', () => ({ useDiscardGuard: () => ({}) }));
vi.mock('@/hooks/use-reverse-geocode', () => ({ reverseGeocodePlaceName: mocks.place }));
vi.mock('@/lib/haptics', () => ({ hapticError: () => {}, hapticSuccess: () => {} }));
vi.mock('@/lib/confirm', () => ({ confirm: mocks.confirm }));
vi.mock('@/lib/query-focus', () => ({ watchQueryFocus: () => () => {} }));
vi.mock('@/lib/query/locations', () => ({ invalidateLocationSummaries: async () => {} }));
vi.mock('@/lib/query/observations', () => ({ createObservation: mocks.create }));
vi.mock('@/lib/query/push-tokens', () => ({ requestBirdAlert: mocks.alert }));

const report: ObservationFormValue = {
  speciesId: 1, count: 1, observedAt: new Date(), comment: '', imagePath: null, activity: 'rastande',
  alertRequested: true, location: { kind: 'coords', latitude: 56, longitude: 13 },
};

type Node = { children?: ReactNode; onSubmit?: (value: ObservationFormValue) => void };

/** Opens a composer and returns its "Larma". */
function openComposer(value = report): () => void {
  let submit: Node['onSubmit'];
  const visit = (node: ReactNode) => Children.forEach(node, (child) => {
    if (!isValidElement(child)) return;
    const { props } = child as ReactElement<Node>;
    submit ??= props.onSubmit;
    visit(props.children);
  });
  visit(NewObservationScreen());
  return () => submit!(value);
}
const feedIds = () => queryClient.getQueryData<{ id: string }[]>(queryKeys.feed)?.map((row) => row.id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  mocks.create.mockImplementation(async (id: string) => id);
  mocks.alert.mockResolvedValue(undefined);
  mocks.place.mockResolvedValue('Storgatan, Markaryd');
  queryClient.setQueryData(queryKeys.feed, [{ id: 'older' }]);
});
afterEach(() => {
  vi.useRealTimers();
  queryClient.clear();
  onlineManager.setOnline(true);
});

it('sends one report and one alert for two fast taps', async () => {
  const larma = openComposer();
  larma();
  larma();
  await vi.advanceTimersByTimeAsync(10);
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(mocks.alert).toHaveBeenCalledExactlyOnceWith('report-id', 'Storgatan, Markaryd');
  expect(mocks.back).toHaveBeenCalledOnce();
  expect(feedIds()).toEqual(['report-id', 'older']);
});

it('puts a new report at a saved lokal on the map before the refetch', async () => {
  mocks.create.mockReturnValue(new Promise(() => {}));
  const location = { kind: 'saved' as const, id: 7, name: 'Sjöfågeltornet', latitude: 56.49, longitude: 13.55 };
  openComposer({ ...report, alertRequested: false, location })();
  await vi.advanceTimersByTimeAsync(10);
  expect(queryClient.getQueryData<FeedObservation[]>(queryKeys.feed)?.[0]).toMatchObject({
    latitude: null, longitude: null,
    locationId: 7, locationName: 'Sjöfågeltornet', locationLatitude: 56.49, locationLongitude: 13.55,
  });
});

it('says at once that it failed without a connection, stays open, and sends nothing by itself later', async () => {
  onlineManager.setOnline(false);
  mocks.create.mockRejectedValueOnce(new TypeError('Network request failed'));
  const larma = openComposer();
  larma();
  await vi.advanceTimersByTimeAsync(10);
  expect(mocks.toast).toHaveBeenCalledExactlyOnceWith(sv.observation.saveFailed, 'error');
  expect(mocks.back).not.toHaveBeenCalled();
  expect(feedIds()).toEqual(['older']);

  onlineManager.setOnline(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(mocks.alert).not.toHaveBeenCalled();

  // The next tap is the same report, not a second one.
  larma();
  await vi.advanceTimersByTimeAsync(10);
  expect(mocks.create.mock.calls.map(([id]) => id)).toEqual(['report-id', 'report-id']);
  expect(mocks.alert).toHaveBeenCalledOnce();
});

it('alerts without a place name when the lookup takes too long', async () => {
  mocks.place.mockReturnValue(new Promise(() => {}));
  openComposer()();
  await vi.advanceTimersByTimeAsync(2_900);
  expect(mocks.alert).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(mocks.alert).toHaveBeenCalledExactlyOnceWith('report-id', null);
});

it('says when the alert did not go out, and sends it again only on request', async () => {
  mocks.alert.mockRejectedValueOnce(new Error('timed out')).mockRejectedValueOnce(new Error('timed out'));
  mocks.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  openComposer()();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.confirm).toHaveBeenCalledTimes(2);
  expect(mocks.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ title: sv.observation.alertFailedTitle, message: sv.observation.alertFailedMessage }),
  );
  expect(mocks.alert).toHaveBeenCalledTimes(2);
  expect(mocks.create).toHaveBeenCalledOnce();
});
