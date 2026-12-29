import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import AuthCallbackScreen from '@/app/auth/callback';
import { sv } from '@/lib/i18n/sv';

// The screen a sign-in link opens, run without a renderer: state and refs live
// here between renders, as they do while the screen stays open.
const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  cells: [] as unknown[],
  next: 0,
  exchange: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('react', async (importOriginal) => {
  const cell = <T,>(initial: T) => {
    const at = mocks.next++;
    if (!(at in mocks.cells)) mocks.cells[at] = initial;
    return at;
  };
  return {
    ...(await importOriginal<typeof import('react')>()),
    useEffect: (effect: () => void) => void effect(),
    useRef: (initial: unknown) => mocks.cells[cell({ current: initial })],
    useState: (initial: unknown) => {
      const at = cell(initial);
      return [mocks.cells[at], (value: unknown) => void (mocks.cells[at] = value)];
    },
  };
});
vi.mock('react-native', () => ({
  ActivityIndicator: () => null, View: () => null, StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: () => null }));
vi.mock('expo-router', () => ({
  router: { replace: mocks.replace }, useLocalSearchParams: () => mocks.params,
}));
vi.mock('@/components/icon', () => ({ ALERT: 'alert' }));
vi.mock('@/components/state-block', () => ({ StateBlock: () => null }));
vi.mock('@/components/themed-text', () => ({ ThemedText: () => null }));
vi.mock('@/components/themed-view', () => ({ ThemedView: () => null }));
vi.mock('@/constants/theme', () => ({ Spacing: {} }));
vi.mock('@/constants/shared-styles', () => ({ sharedStyles: {} }));
vi.mock('@/hooks/use-theme', () => ({ useTheme: () => ({}) }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ exchangeMagicLinkCode: mocks.exchange }) }));

type Props = { children?: ReactNode; message?: string; action?: { label: string; onPress: () => void } };

/** Opens a link and returns what the screen says; no `message` means it is still verifying. */
async function open(params: Record<string, string>) {
  mocks.params = params;
  let props: Props = {};
  // The second render shows what the exchange answered.
  for (let render = 0; render < 2; render++) {
    mocks.next = 0;
    props = {};
    const visit = (node: ReactNode) => Children.forEach(node, (child) => {
      if (!isValidElement(child)) return;
      const element = child as ReactElement<Props>;
      if (element.props.message) props = element.props;
      visit(element.props.children);
    });
    visit(AuthCallbackScreen());
    await Promise.resolve();
    await Promise.resolve();
  }
  return props;
}

beforeEach(() => {
  mocks.cells = [];
  vi.resetAllMocks();
  mocks.exchange.mockResolvedValue({});
});

it('says that an expired or already used link can not be used', async () => {
  // What Supabase puts on the link it sends the member back with.
  const { message } = await open({
    error: 'access_denied', error_code: 'otp_expired', error_description: 'Email link is invalid or has expired',
  });
  expect(message).toBe(sv.login.errors.verifyFailed);
});

it('does not blame the link for a fault on the server', async () => {
  const { message } = await open({ error: 'server_error', error_code: 'unexpected_failure' });
  expect(message).toBe(sv.login.errors.callbackFailed);
});

it('sees a failure that only has a code: Supabase leaves `error` out for some statuses', async () => {
  const { message } = await open({ error_code: 'flow_state_not_found' });
  expect(message).toBe(sv.login.errors.verifyFailed);
});

it.each<Record<string, string>>([{}, { code: '' }])('says that a link without a code is incomplete, and leads back to sign-in (%j)', async (params) => {
  const { message, action } = await open(params);
  expect(message).toBe(sv.login.errors.callbackMissingCode);
  expect(action?.label).toBe(sv.nav.logIn);
  action?.onPress();
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith('/sign-in');
  expect(mocks.exchange).not.toHaveBeenCalled();
});

it('redeems a code once and keeps verifying until the session takes over', async () => {
  expect((await open({ code: 'good' })).message).toBeUndefined();
  expect(mocks.exchange).toHaveBeenCalledExactlyOnceWith('good');
});

it('redeems a newer link opened while the failure of an older one is showing', async () => {
  mocks.exchange.mockResolvedValueOnce({ error: sv.login.errors.verifyFailed });
  expect((await open({ code: 'old' })).message).toBe(sv.login.errors.verifyFailed);
  expect((await open({ code: 'new' })).message).toBeUndefined();
  expect(mocks.exchange.mock.calls).toEqual([['old'], ['new']]);
});
