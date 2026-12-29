import { MutationObserver, type MutationObserverOptions } from '@tanstack/react-query';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import ObservationEditScreen from '@/app/observation/[id]/edit';
import { Map } from '@/components/map';
import type { ObservationFormValue } from '@/components/observation-form';
import { ObservationMap } from '@/components/observation-map';
import { queryClient } from '@/lib/query-client';
import { queryKeys } from '@/lib/query/keys';
import type { FeedObservation } from '@/lib/query/observations';

// Editing a report, up to the moment the server has answered. As in
// `new-report.test.tsx` the screen runs without a renderer and nothing is sent.
const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, () => {}],
}));
vi.mock('react-native', () => ({
  Modal: () => null, Pressable: () => null, View: () => null,
  Platform: { OS: 'ios' }, StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => ({ data: queryClient.getQueryData(queryKey) }),
  useMutation: (options: MutationObserverOptions<unknown, Error, unknown, unknown>) => {
    const observer = new MutationObserver(queryClient, options);
    return { isPending: false, mutate: (value: unknown) => void observer.mutate(value).catch(() => {}) };
  },
}));
vi.mock('@/lib/query-client', async () => {
  const { QueryClient } = await import('@tanstack/react-query');
  return { queryClient: new QueryClient() };
});
vi.mock('expo-router', () => ({
  router: {}, Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'report' }),
}));
vi.mock('@/components/floating-control', () => ({ ExpandBadge: () => null, FloatingIconButton: () => null }));
vi.mock('@/components/header-button', () => ({
  HeaderButton: () => null, headerLeftAction: () => ({}), headerRightAction: () => ({}),
}));
vi.mock('@/components/header-dismiss-button', () => ({ HeaderDismissButton: () => null }));
vi.mock('@/components/icon', () => ({ ALERT: 'alert', CLOSE: 'close', EXPAND: 'expand' }));
vi.mock('@/components/map', () => ({ Map: () => null }));
vi.mock('@/components/observation-form', () => ({ ObservationForm: () => null, formToInput: (v: object) => v }));
vi.mock('@/components/screen', () => ({ Screen: () => null }));
vi.mock('@/components/skeleton', () => ({ Skeleton: () => null }));
vi.mock('@/components/state-block', () => ({ ErrorBlock: () => null, StateBlock: () => null }));
vi.mock('@/components/themed-text', () => ({ ThemedText: () => null }));
vi.mock('@/components/themed-view', () => ({ ThemedView: () => null }));
vi.mock('@/components/toast', () => ({ showToast: () => {} }));
vi.mock('@/constants/surface', () => ({ SurfaceRadius: {}, SurfaceStyles: {} }));
vi.mock('@/constants/theme', () => ({ Spacing: {} }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { id: 'member' } }) }));
vi.mock('@/hooks/use-discard-guard', () => ({ useDiscardGuard: () => ({}) }));
vi.mock('@/hooks/use-theme', () => ({ useTheme: () => ({}) }));
vi.mock('@/lib/haptics', () => ({ hapticError: () => {}, hapticSuccess: () => {} }));
vi.mock('@/lib/query/locations', () => ({ invalidateLocationSummaries: async () => {} }));
vi.mock('@/lib/query/observations', () => ({
  deleteObservation: vi.fn(), updateObservation: mocks.update,
  observationQueryOptions: (id: string) => ({ queryKey: ['observation', id] }),
}));
vi.mock('@/lib/query/storage', () => ({ deleteUpload: async () => {} }));

type Props = {
  children?: ReactNode;
  initial?: ObservationFormValue;
  onSubmit?: (value: ObservationFormValue) => void;
};

function find(tree: ReactNode, wanted: (element: ReactElement<Props>) => boolean): ReactElement<Props> | undefined {
  let found: ReactElement<Props> | undefined;
  const visit = (node: ReactNode) => Children.forEach(node, (child) => {
    if (found || !isValidElement(child)) return;
    const element = child as ReactElement<Props>;
    if (wanted(element)) found = element;
    else visit(element.props.children);
  });
  visit(tree);
  return found;
}

/** Saves the report with another place, and returns the row the open detail screen shows. */
async function moveTo(location: ObservationFormValue['location']) {
  const form = find(ObservationEditScreen(), ({ props }) => !!props.onSubmit)!.props;
  form.onSubmit!({ ...form.initial!, location });
  await vi.waitFor(() => expect(mocks.update).toHaveBeenCalled());
  return queryClient.getQueryData<FeedObservation>(queryKeys.observation('report'))!;
}

const row = {
  id: 'report', userId: 'member', speciesId: 1, count: 1, observedAt: new Date(), comment: null,
  latitude: null, longitude: null, imagePath: null, activity: 'rastande',
  locationId: 1, locationName: 'Gamla lokalen', locationLatitude: 56.4, locationLongitude: 13.5,
} as FeedObservation;

beforeEach(() => {
  // The answer never comes, so only the row written on the phone is there.
  mocks.update.mockReset().mockReturnValue(new Promise(() => {}));
  queryClient.setQueryData(queryKeys.observation('report'), row);
  queryClient.setQueryData(queryKeys.feed, [row]);
});
afterEach(() => queryClient.clear());

it('moves the pin with the report before the refetch', async () => {
  const moved = await moveTo({ kind: 'saved', id: 2, name: 'Sjöfågeltornet', latitude: 56.49, longitude: 13.55 });
  expect(moved).toMatchObject({
    locationId: 2, locationName: 'Sjöfågeltornet', locationLatitude: 56.49, locationLongitude: 13.55,
  });
  expect(queryClient.getQueryData<FeedObservation[]>(queryKeys.feed)).toEqual([moved]);
});

it('shows no map for a lokal without a position, rather than the old one', async () => {
  expect(await moveTo({ kind: 'saved', id: 3, name: 'Utan läge' })).toMatchObject({
    latitude: null, longitude: null, locationId: 3, locationLatitude: null, locationLongitude: null,
  });
});

it('drops the lokal when the report moves to a point on the map', async () => {
  expect(await moveTo({ kind: 'coords', latitude: 56.5, longitude: 13.7 })).toMatchObject({
    latitude: 56.5, longitude: 13.7,
    locationId: null, locationName: null, locationLatitude: null, locationLongitude: null,
  });
});

it('makes a new map for a new position: a map only reads its area when it is made', () => {
  const keyAt = (latitude: number, longitude: number) =>
    find(ObservationMap({ latitude, longitude }), ({ type }) => type === Map)!.key;
  expect(keyAt(56.49, 13.55)).not.toBe(keyAt(56.4, 13.5));
  expect(keyAt(56.4, 13.5)).toBe(keyAt(56.4, 13.5));
});
