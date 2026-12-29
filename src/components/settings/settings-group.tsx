/**
 * Grouped settings card — the Linear/Notion "section label + one bordered card of
 * rows" grammar. The label above the card uses the shared
 * `SectionHeader`; the card is a hairline-bordered surface whose rows are split by
 * hairline dividers; an optional footer caption sits beneath.
 *
 * Ported from the edenmind reference so the whole app shares one settings idiom.
 */
import { Children, isValidElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { SectionHeader } from '@/components/section-header';
import { ThemedText } from '@/components/themed-text';
import { SurfaceStyles } from '@/constants/surface';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type SettingsGroupProps = {
  /** Section label rendered above the card (sentence-case). */
  title?: string;
  /** Footer caption beneath the card — long-form context. */
  footer?: string;
  children: ReactNode;
};

export function SettingsGroup({ title, footer, children }: SettingsGroupProps) {
  const theme = useTheme();
  const items = Children.toArray(children).filter(Boolean);

  return (
    <View style={styles.section}>
      {title ? <SectionHeader title={title} /> : null}

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {items.map((child, index) => (
          <View
            key={isValidElement(child) && child.key !== null ? child.key : index}
            style={
              index > 0
                ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }
                : undefined
            }
          >
            {child}
          </View>
        ))}
      </View>

      {footer ? (
        <ThemedText type="small" themeColor="mutedForeground" style={styles.footer}>
          {footer}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  card: { ...SurfaceStyles.flatGroup },
  footer: { marginHorizontal: Spacing.one },
});
