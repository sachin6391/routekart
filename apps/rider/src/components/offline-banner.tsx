import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsOnline } from '@/hooks/use-online';
import { colors, font } from '@/lib/theme';

/** A red strip at the top of every screen while the phone has no internet. */
export function OfflineBanner() {
  const online = useIsOnline();
  const insets = useSafeAreaInsets();
  if (online) return null;
  return (
    <View style={[styles.banner, { paddingTop: insets.top + 8 }]} accessibilityRole="alert">
      <Text style={styles.text}>No internet / Internet nahi hai</Text>
      <Text style={styles.small}>You can look at orders, but cannot update them.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colors.offlineBg, paddingHorizontal: 16, paddingBottom: 10 },
  text: { color: '#FFFFFF', fontSize: font.body, fontWeight: '800', textAlign: 'center' },
  small: { color: '#FFFFFF', fontSize: font.small, textAlign: 'center' },
});
