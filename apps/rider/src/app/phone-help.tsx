import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BigButton } from '@/components/big-button';
import { colors, font, GAP, RADIUS } from '@/lib/theme';

interface Brand {
  name: string;
  steps: string[];
}

/** Menu names differ a little between phone models and Android versions. */
const BRANDS: Brand[] = [
  {
    name: 'Xiaomi / Redmi / POCO',
    steps: [
      'Open settings (button below) → Battery saver → No restrictions.',
      'Turn on Autostart.',
      'In recent apps, pull RouteKart down to lock it (a lock icon shows).',
    ],
  },
  {
    name: 'Vivo / iQOO',
    steps: [
      'Settings → Battery → Background power consumption management → RouteKart → Allow.',
      'Settings → Apps → Autostart → turn on RouteKart.',
    ],
  },
  {
    name: 'Oppo / Realme / OnePlus',
    steps: [
      'Open settings (button below) → Battery → Allow background activity (or "Unrestricted").',
      'Turn on Allow auto launch / Auto startup.',
    ],
  },
  {
    name: 'Samsung',
    steps: [
      'Open settings (button below) → Battery → Unrestricted.',
      'Settings → Battery → Background usage limits: make sure RouteKart is not in "Sleeping apps".',
    ],
  },
  {
    name: 'Any phone',
    steps: [
      'Open settings (button below) → Permissions → Location → Allow all the time.',
      'Battery → Unrestricted / Don’t optimise.',
    ],
  },
];

export default function PhoneHelpScreen() {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.lead}>
        Some phones stop apps in the background to save battery. Then your location stops when the
        screen locks. Do these steps once.
      </Text>
      <Text style={styles.lead}>
        Kuch phone battery bachane ke liye background apps band kar dete hain. Ye steps ek baar kar
        lo.
      </Text>
      <BigButton
        label="Open RouteKart settings"
        hint="App settings kholo"
        onPress={() => void Linking.openSettings()}
      />
      {BRANDS.map((brand) => (
        <View key={brand.name} style={styles.card}>
          <Text style={styles.brand}>{brand.name}</Text>
          {brand.steps.map((s, i) => (
            <Text key={s} style={styles.step}>
              {i + 1}. {s}
            </Text>
          ))}
        </View>
      ))}
      <Text style={styles.small}>Still stopping? See dontkillmyapp.com for your phone model.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: GAP, paddingBottom: 48 },
  lead: { fontSize: font.body, color: colors.text, lineHeight: 26 },
  card: {
    backgroundColor: colors.card,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  brand: { fontSize: font.title, fontWeight: '800', color: colors.text },
  step: { fontSize: font.body, color: colors.text, lineHeight: 26 },
  small: { fontSize: font.small, color: colors.muted, textAlign: 'center' },
});
