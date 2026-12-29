import {
  ActivityIndicator,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { PressableScale, type PressableScaleHaptic } from '@/components/pressable-scale';
import { ThemedText } from '@/components/themed-text';
import { SurfaceRadius } from '@/constants/surface';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'destructive' | 'tint' | 'outline';
  /** `default` is the 52pt screen CTA; `compact` (44pt) is for inline buttons that
   *  sit in a row of content (an inline "reveal"), not as the page's primary action. */
  size?: 'default' | 'compact';
  loading?: boolean;
  /** Haptic intent on press. Defaults to `'press'` (light); destructive CTAs can
   *  pass `'commit'` for a firmer confirm. */
  haptic?: PressableScaleHaptic;
  style?: StyleProp<ViewStyle>;
};

/**
 * Themed pressable button. `primary` is a filled brand button, `secondary` a
 * bordered/quiet button, `destructive` a filled danger button. While `loading`
 * it shows a spinner and is non-interactive. Press feedback (scale + slight
 * opacity dim, animated release, light haptic) comes from `PressableScale`.
 */
export function Button({
  title,
  variant = 'primary',
  size = 'default',
  loading = false,
  disabled,
  haptic,
  accessibilityLabel,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  // `secondary` is FILLED (quiet), not a transparent ghost. Transparent worked
  // only as long as every secondary button sat on the app background: over the
  // map, "Använd min position" was a hairline outline and a label floating on
  // satellite tiles — unreadable, and invisible altogether over pale water. A
  // real surface carries its own contrast wherever it lands, which is what a
  // button that can sit on arbitrary content needs. On the app background the
  // token is a near-invisible step (#EEF3F1 / #232724), so it reads the same as
  // before everywhere it already worked.
  const background =
    variant === 'outline'
      ? theme.card
      : variant === 'primary'
        ? theme.primary
        : variant === 'destructive'
          ? theme.destructiveFill
          : variant === 'tint'
            ? theme.primary
            : theme.secondary;
  const labelColor =
    variant === 'outline'
      ? theme.mutedForeground
      : variant === 'secondary'
        ? theme.secondaryForeground
        : variant === 'tint'
          ? theme.badgeForeground
          : theme.primaryForeground;

  return (
    <PressableScale
      variant="button"
      haptic={haptic}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      // Via the prop, not the style array: `PressableScale`'s animated style
      // writes `opacity` last, so a static dim here never actually rendered — a
      // disabled button looked exactly like an enabled one.
      dimmed={isDisabled}
      style={[
        styles.button,
        size === 'compact' && styles.compact,
        { backgroundColor: background },
        (variant === 'secondary' || variant === 'outline') && {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.border,
        },
        style,
      ]}
      {...rest}
    >
      {/* The label is one line, ellipsized. A title too wide for its button used
          to be cut off with NO ellipsis — "Visa 51 träffar" rendered as
          "Visa 51" and read as if that were the whole label. An ellipsis at
          least shows something was dropped; when it appears, pass a shorter
          `title` plus a full `accessibilityLabel` (see the filter sheet). */}
      {loading ? (
        <ActivityIndicator color={labelColor} />
      ) : (
        <ThemedText type="smallBold" numberOfLines={1} style={{ color: labelColor }}>
          {title}
        </ThemedText>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: SurfaceRadius.sm,
    minHeight: 52,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
