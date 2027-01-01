import { useBatteryLevel } from 'expo-battery';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { OFFLINE_ACTION_MESSAGE, useIsOnline } from '@/hooks/use-online';
import { useGpsStatus, useNow, useTracking } from '@/hooks/use-tracking';
import { errorMessage } from '@/lib/api-error';
import { formatAgo } from '@/lib/format';
import { colors, font, GAP, RADIUS } from '@/lib/theme';
import { startDuty, stopDuty } from '@/lib/tracking/duty';
import {
  ensureGpsOn,
  hasBackgroundLocation,
  requestBackgroundLocation,
  requestForegroundLocation,
  requestNotifications,
} from '@/lib/tracking/permissions';
import { BigButton } from './big-button';
import { PermissionSheet, type PermissionSheetKind } from './permission-sheet';
import { ErrorBox } from './states';

/**
 * Duty toggle and tracking status, at the top of the Today tab.
 * Start duty walks through the permissions one step at a time before starting GPS.
 */
export function DutyCard() {
  const tracking = useTracking();
  const online = useIsOnline();
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<PermissionSheetKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** After both location permissions: GPS on, notifications, then start. */
  const finishStart = () =>
    run(async () => {
      if (!(await ensureGpsOn())) {
        setSheet('gps-off');
        return;
      }
      await requestNotifications();
      await startDuty();
    });

  const begin = () =>
    run(async () => {
      if (!online) {
        Alert.alert('No internet / Internet nahi hai', OFFLINE_ACTION_MESSAGE);
        return;
      }
      const foreground = await requestForegroundLocation();
      if (foreground !== 'granted') {
        setSheet(foreground === 'blocked' ? 'foreground-blocked' : 'foreground-denied');
        return;
      }
      if (!(await hasBackgroundLocation())) {
        setSheet('explain-background');
        return;
      }
      setBusy(false);
      await finishStart();
    });

  const onSheetContinue = () => {
    const kind = sheet;
    setSheet(null);
    if (kind === 'explain-background') {
      void run(async () => {
        if (await requestBackgroundLocation()) {
          setBusy(false);
          await finishStart();
        } else setSheet('background-denied');
      });
    } else void begin();
  };

  const confirmStop = () =>
    Alert.alert('Stop duty? / Duty band karni hai?', 'Your location will stop going to the shop.', [
      { text: 'No / Nahi', style: 'cancel' },
      {
        text: 'Stop duty',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            const { serverTold } = await stopDuty();
            if (!serverTold) {
              setError(
                'Duty stopped on this phone. No internet, so the shop sees you offline in about 2 minutes.',
              );
            }
          }),
      },
    ]);

  return (
    <View style={[styles.card, tracking.onDuty ? styles.cardOn : styles.cardOff]}>
      <Text style={styles.title}>
        {tracking.onDuty ? '🟢 On duty / Duty par' : '⚪ Off duty / Duty band'}
      </Text>
      {tracking.onDuty ? (
        <BigButton
          label="Stop duty"
          hint="Duty band"
          variant="danger"
          onPress={confirmStop}
          loading={busy}
        />
      ) : (
        <BigButton
          label="Start duty"
          hint="Duty shuru"
          variant="success"
          onPress={() => void begin()}
          loading={busy}
        />
      )}
      {error ? <ErrorBox message={error} /> : null}
      {tracking.onDuty ? <TrackingStatus /> : null}
      <PermissionSheet kind={sheet} onContinue={onSheetContinue} onCancel={() => setSheet(null)} />
    </View>
  );
}

function TrackingStatus() {
  const tracking = useTracking();
  const gps = useGpsStatus(tracking.onDuty);
  const battery = useBatteryLevel();
  const now = useNow();
  const router = useRouter();
  const gpsOk = gps.running && gps.servicesOn;

  return (
    <View style={styles.status}>
      <Row
        label="GPS"
        value={gpsOk ? 'On / Chalu' : gps.servicesOn ? 'Starting… / Shuru ho raha' : 'Off / Band'}
        bad={!gpsOk}
      />
      <Row
        label="Mode"
        value={tracking.adaptive.mode === 'moving' ? 'Moving (every 5 s)' : 'Stopped (every 60 s)'}
      />
      <Row label="Last sent / Bheja" value={formatAgo(tracking.lastSentAt, now)} />
      <Row
        label="Waiting to send / Baaki"
        value={String(tracking.pending)}
        bad={tracking.pending > 0}
      />
      <Row label="Battery" value={battery >= 0 ? `${Math.round(battery * 100)}%` : '–'} />
      {tracking.lastError && tracking.pending > 0 ? (
        <Text style={styles.small}>Last problem: {tracking.lastError.split('\n')[0]}</Text>
      ) : null}
      <Pressable accessibilityRole="link" onPress={() => router.push('/phone-help')}>
        <Text style={styles.link}>Tracking stops when the screen locks? Phone settings help →</Text>
      </Pressable>
    </View>
  );
}

function Row({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, bad && styles.bad]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS, borderWidth: 3, padding: 16, gap: 12, marginBottom: 8 },
  cardOn: { backgroundColor: '#F0FDF4', borderColor: colors.success },
  cardOff: { backgroundColor: colors.card, borderColor: colors.border },
  title: { fontSize: font.title, fontWeight: '900', color: colors.text },
  status: { gap: 6, paddingTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: GAP },
  rowLabel: { fontSize: font.body, color: colors.muted },
  rowValue: { fontSize: font.body, fontWeight: '800', color: colors.text },
  bad: { color: colors.danger },
  small: { fontSize: font.small, color: colors.muted },
  link: { fontSize: font.small, color: colors.primary, fontWeight: '700', paddingVertical: 6 },
});
