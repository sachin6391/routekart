import { Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, font, GAP } from '@/lib/theme';
import { BigButton } from './big-button';

export type PermissionSheetKind =
  | 'explain-background'
  | 'foreground-denied'
  | 'foreground-blocked'
  | 'background-denied'
  | 'gps-off';

interface Copy {
  title: string;
  lines: string[];
  steps?: string[];
}

const COPY: Record<PermissionSheetKind, Copy> = {
  'explain-background': {
    title: 'One more step: "Allow all the time"\nEk aur step: "Allow all the time"',
    lines: [
      'While you are on duty, your shop sees where you are, even when the screen is locked or you use another app.',
      'For this, Android needs location set to "Allow all the time".',
      'Duty par hote hue, phone lock ho ya doosra app khula ho, tab bhi dukaan aapki location dekh sakti hai.',
      'Location only goes out while you are on duty. Stop duty and it stops.',
    ],
    steps: [
      'Tap "Continue" below. Settings will open.',
      'Tap "Location" (if you see it), then choose "Allow all the time".',
      'Come back to RouteKart with the back button.',
    ],
  },
  'foreground-denied': {
    title: 'Location is needed\nLocation chahiye',
    lines: [
      'RouteKart needs your location to start duty. Tap "Try again" and choose "While using the app".',
    ],
  },
  'foreground-blocked': {
    title: 'Location is turned off for RouteKart\nRouteKart ki location band hai',
    lines: ['Turn it on in Settings, then come back and tap "Try again".'],
    steps: [
      'Tap "Open settings".',
      'Tap "Permissions", then "Location".',
      'Choose "Allow all the time".',
    ],
  },
  'background-denied': {
    title: '"Allow all the time" is not on\n"Allow all the time" on nahi hai',
    lines: [
      'Without it, tracking stops when the screen locks, and your shop cannot see you.',
      'Iske bina screen lock hote hi tracking ruk jaati hai.',
    ],
    steps: [
      'Tap "Open settings".',
      'Tap "Permissions", then "Location".',
      'Choose "Allow all the time", then come back and tap "Try again".',
    ],
  },
  'gps-off': {
    title: 'Location (GPS) is off\nPhone ki location band hai',
    lines: ['Swipe down from the top of the screen and turn on "Location", then tap "Try again".'],
  },
};

interface PermissionSheetProps {
  kind: PermissionSheetKind | null;
  onContinue: () => void;
  onCancel: () => void;
}

/** Explains a permission step in simple words, with the right button for it. */
export function PermissionSheet({ kind, onContinue, onCancel }: PermissionSheetProps) {
  if (!kind) return null;
  const copy = COPY[kind];
  const needsSettings = kind === 'foreground-blocked' || kind === 'background-denied';
  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.icon}>📍</Text>
        <Text style={styles.title}>{copy.title}</Text>
        {copy.lines.map((line) => (
          <Text key={line} style={styles.body}>
            {line}
          </Text>
        ))}
        {copy.steps ? (
          <View style={styles.steps}>
            {copy.steps.map((s, i) => (
              <Text key={s} style={styles.step}>
                {i + 1}. {s}
              </Text>
            ))}
          </View>
        ) : null}
        {needsSettings ? (
          <BigButton
            label="Open settings"
            hint="Settings kholo"
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
        <BigButton
          label={kind === 'explain-background' ? 'Continue' : 'Try again'}
          hint={kind === 'explain-background' ? 'Aage badho' : 'Dobara try karo'}
          variant={needsSettings ? 'neutral' : 'primary'}
          onPress={onContinue}
        />
        <BigButton label="Not now" hint="Abhi nahi" variant="neutral" onPress={onCancel} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: GAP, paddingTop: 48, backgroundColor: colors.bg, flexGrow: 1 },
  icon: { fontSize: 56, textAlign: 'center' },
  title: { fontSize: font.title, fontWeight: '900', color: colors.text, textAlign: 'center' },
  body: { fontSize: font.body, color: colors.text, lineHeight: 26 },
  steps: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.border,
    padding: 16,
    gap: 8,
  },
  step: { fontSize: font.body, color: colors.text, fontWeight: '600' },
});
