import { Platform, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import changelog from '@/lib/changelog.json';
import { changelogFor } from '@/lib/changelog-view';

// What changed, version by version. Bundled with the app, so it reads offline. The
// route is registered in the root layout and pushed from Profil.
export default function ChangelogScreen() {
  return (
    <Screen inset="sub" bottomInset contentContainerStyle={styles.content}>
      {changelogFor(changelog, Platform.OS).map(({ version, month, notes }) => (
        <View key={version} style={styles.entry}>
          <View>
            <ThemedText type="heading" accessibilityRole="header">
              {version}
            </ThemedText>
            <ThemedText type="small" themeColor="mutedForeground">
              {month}
            </ThemedText>
          </View>
          {notes.map((note) => (
            <View key={note} style={styles.note} accessible accessibilityLabel={note}>
              <ThemedText>•</ThemedText>
              <ThemedText style={styles.text}>{note}</ThemedText>
            </View>
          ))}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  entry: { gap: Spacing.two },
  note: { flexDirection: 'row', gap: Spacing.two },
  text: { flex: 1 },
});
