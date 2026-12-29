/**
 * Returns the active color palette. Reads the resolved scheme from
 * `ThemeModeProvider` (which honors the user's light/dark/system choice), so an
 * in-app override takes effect immediately, and steps up to the contrast palette when
 * the phone asks for one.
 *
 * Learn more about light and dark modes:
 * https://docs.expo.dev/develop/user-interface/color-themes/
 */

import { Colors, ContrastColors, type ThemeColors } from '@/constants/theme';
import { useMoreContrast } from '@/hooks/use-more-contrast';
import { useThemeMode } from '@/hooks/use-theme-mode';

export function useTheme(): ThemeColors {
  const { colorScheme } = useThemeMode();
  const moreContrast = useMoreContrast();

  return (moreContrast ? ContrastColors : Colors)[colorScheme];
}
