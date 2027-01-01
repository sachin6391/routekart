import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BigButton } from '@/components/big-button';
import { colors, font, GAP, RADIUS } from '@/lib/theme';
import { useCurrentUser, useAuth } from '@/providers/auth-provider';

export default function ProfileScreen() {
  const { logout } = useAuth();
  const { user, business } = useCurrentUser();
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const confirmLogout = () =>
    Alert.alert(
      'Log out? / Logout karna hai?',
      'Duty stops, and you will need your password to log in again.',
      [
        { text: 'No / Nahi', style: 'cancel' },
        {
          text: 'Log out',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            void logout();
          },
        },
      ],
    );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Row label="Name / Naam" value={user.name} />
        <Row label="Phone / Phone" value={user.phone} />
        <Row label="Shop / Dukaan" value={business.name} />
      </View>
      <BigButton
        label="Phone settings help"
        hint="Tracking band ho jaaye to"
        variant="neutral"
        onPress={() => router.push('/phone-help')}
      />
      <BigButton
        label="Log out"
        hint="Logout karo"
        variant="danger"
        onPress={confirmLogout}
        loading={busy}
      />
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: GAP * 1.5 },
  card: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 16,
    gap: GAP,
  },
  row: { gap: 2 },
  label: { fontSize: font.small, color: colors.muted, fontWeight: '600' },
  value: { fontSize: font.title, color: colors.text, fontWeight: '800' },
});
