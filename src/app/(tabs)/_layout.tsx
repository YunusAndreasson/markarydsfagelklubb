import { NativeTabs } from 'expo-router/native-tabs';
import { type ComponentProps } from 'react';
import { DynamicColorIOS, Platform } from 'react-native';

import { Colors, ContrastColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { sv } from '@/lib/i18n/sv';
import { canvasColor } from '@/lib/wide-color';

// Native bottom tabs: UITabBarController on iOS (Liquid Glass on iOS 26),
// Material bottom navigation on Android. Icons are platform-native — SF Symbols
// on iOS (`sf`, no assets), Material Symbols on Android (`md`).
// Mirrors edenmind's tab shell; here the three triggers are the
// mafk IA: Larm · Lokaler · Profil — all nouns (destinations). "Larm" is the
// club's alerts stream (the feed); the create action ("Larma") is a header button
// on it that opens the compose modal (see the root `_layout` `new` route), so the
// destination and its verb sit together instead of on separate tabs. "Lokaler" is
// the club's birding sites on a map. Profil stays rightmost (convention).
const { Trigger } = NativeTabs;

// Default tab when entering the group at "/". `anchor` is the SDK 54+ key.
// The Larm tab is the `(home)` group (a nested Stack so it gets a native title);
// `profile` is likewise a Stack-wrapped folder.
export const unstable_settings = { anchor: '(home)' };

export default function TabsLayout() {
  const theme = useTheme();

  // The Android Material tab bar tracks the system uiMode, not RN's in-app
  // Appearance override, so an in-app theme change leaves it stale. Color it
  // explicitly from the resolved theme so it always matches. iOS keeps the
  // default (Liquid Glass) bar — UIKit re-tints it via Appearance — and just
  // gets the brand accent as a dynamic color.
  const barProps: Partial<ComponentProps<typeof NativeTabs>> =
    Platform.OS === 'android'
      ? {
          // Match the screen background so the bar reads as seamless chrome
          // rather than a brighter elevated surface.
          backgroundColor: theme.background,
          iconColor: { default: theme.mutedForeground, selected: theme.tint },
          labelStyle: {
            default: { color: theme.mutedForeground },
            selected: { color: theme.tint },
          },
          indicatorColor: theme.backgroundSelected,
          rippleColor: theme.backgroundSelected,
        }
      : {
          // iOS 26: the bar shrinks out of the way while the feed scrolls down.
          minimizeBehavior: 'onScrollDown',
          tintColor: DynamicColorIOS({
            light: canvasColor(Colors.light.tint),
            dark: canvasColor(Colors.dark.tint),
            highContrastLight: canvasColor(ContrastColors.light.tint),
            highContrastDark: canvasColor(ContrastColors.dark.tint),
          }),
        };

  // No haptic on tab press. Neither UITabBar nor Material's bottom navigation
  // ticks — Material answers a tab press with its ripple, and switching tab is
  // navigation, which the finger already felt. An Android-only buzz here made
  // tab switching the loudest movement in the app. See the haptic policy in
  // `PressableScale`.
  return (
    <NativeTabs {...barProps}>
      <Trigger name="(home)">
        <Trigger.Label>{sv.bottomNav.feed}</Trigger.Label>
        {/* "Larm" = the club's alerts stream (the feed). A megaphone reads as
            "announcements broadcast to the club" — not the notifications inbox a
            bell implies. The verb ("Larma") lives on the header button that opens
            the compose modal. Material Symbols `campaign` is the megaphone glyph —
            same native symbol family as the other destinations. */}
        {Platform.OS === 'ios' ? (
          <Trigger.Icon sf="megaphone.fill" />
        ) : (
          <Trigger.Icon md="campaign" />
        )}
      </Trigger>
      <Trigger name="locations">
        <Trigger.Label>{sv.bottomNav.locations}</Trigger.Label>
        {/* A map pin reads as "places / sites" — the club's lokaler. Material Symbols
            `map` is the same font as person/campaign, so no extra font ships. */}
        {Platform.OS === 'ios' ? (
          <Trigger.Icon sf="map.fill" />
        ) : (
          <Trigger.Icon md="map" />
        )}
      </Trigger>
      <Trigger name="profile">
        <Trigger.Label>{sv.bottomNav.profile}</Trigger.Label>
        {Platform.OS === 'ios' ? (
          <Trigger.Icon sf="person.fill" />
        ) : (
          <Trigger.Icon md="person" />
        )}
      </Trigger>
    </NativeTabs>
  );
}
