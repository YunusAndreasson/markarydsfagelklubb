import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ALERT } from '@/components/icon';
import { StateBlock } from '@/components/state-block';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { sharedStyles } from '@/constants/shared-styles';
import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';
import { signInLinkError } from '@/lib/auth/magic-link-error';
import { sv } from '@/lib/i18n/sv';

/**
 * Lands the `mafk://auth/callback?code=…` magic link: redeems the PKCE code for
 * a session. On success the auth listener flips the session and the root gate
 * routes us in (this screen unmounts), so there's nothing to navigate here.
 */
export default function AuthCallbackScreen() {
  const theme = useTheme();
  const { exchangeMagicLinkCode } = useAuth();
  const params = useLocalSearchParams<{
    code?: string;
    error?: string;
    error_code?: string;
  }>();
  const [failed, setFailed] = useState<{ code: string; error: string } | null>(null);
  const handledRef = useRef<string | null>(null);

  const code = typeof params.code === 'string' ? params.code : undefined;

  useEffect(() => {
    // Once per link. A second link opens in this same screen, with a new code.
    if (!code || handledRef.current === code) return;
    handledRef.current = code;
    void (async () => {
      const res = await exchangeMagicLinkCode(code);
      if (res.error) setFailed({ code, error: res.error });
    })();
  }, [code, exchangeMagicLinkCode]);

  let error: string | null = null;
  // Supabase leaves `error` out for some failures; `error_code` is always there.
  if (params.error || params.error_code) error = signInLinkError(params.error_code);
  // The link's parameters are here from the first render, so no code will follow.
  else if (!code) error = sv.login.errors.callbackMissingCode;
  else if (failed?.code === code) error = failed.error;

  return (
    <ThemedView style={sharedStyles.flex}>
      <SafeAreaView style={styles.center}>
        {error ? (
          <StateBlock
            icon={ALERT}
            tone="error"
            title={sv.login.tryAgain}
            message={error}
            action={{ label: sv.nav.logIn, onPress: () => router.replace('/sign-in') }}
          />
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.tint} />
            <ThemedText type="small" themeColor="mutedForeground">
              {sv.login.verifying}
            </ThemedText>
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.four },
  loading: { alignItems: 'center', gap: Spacing.two },
});
