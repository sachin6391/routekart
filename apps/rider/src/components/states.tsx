import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '@/lib/api-error';
import { colors, font, GAP } from '@/lib/theme';
import { BigButton } from './big-button';

export function Loading({ label = 'Loading… / Load ho raha hai…' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Something went wrong / Kuch gadbad hai</Text>
      <Text style={styles.message}>{errorMessage(error)}</Text>
      {onRetry ? <BigButton label="Try again" hint="Dobara try karo" onPress={onRetry} /> : null}
    </View>
  );
}

/** A red box for an error next to a form or button. */
export function ErrorBox({ message }: { message: string }) {
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Text style={styles.boxText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'stretch', padding: 24, gap: GAP },
  muted: { fontSize: font.body, color: colors.muted, textAlign: 'center' },
  title: { fontSize: font.title, fontWeight: '800', color: colors.text, textAlign: 'center' },
  message: { fontSize: font.body, color: colors.text, textAlign: 'center' },
  box: {
    backgroundColor: '#FEE2E2',
    borderColor: colors.danger,
    borderWidth: 2,
    borderRadius: 12,
    padding: 14,
  },
  boxText: { color: '#7F1D1D', fontSize: font.body, fontWeight: '600' },
});
