import { useEffect } from 'react';
import { Alert, AppState } from 'react-native';
import { useIsOnline } from '@/hooks/use-online';
import { resumeDutyIfNeeded } from '@/lib/tracking/duty';
import { connectRiderSocket, disconnectRiderSocket } from '@/lib/tracking/rider-socket';
import { flushPings } from '@/lib/tracking/sender';
import { getTracking, loadTracking } from '@/lib/tracking/tracking-store';

/**
 * Runs while a rider is logged in, and renders nothing:
 * - resumes tracking after the app was restarted while on duty,
 * - uses the socket only while the app is on screen,
 * - sends buffered pings as soon as the internet is back.
 */
export function TrackingSupervisor() {
  const online = useIsOnline();

  useEffect(() => {
    void (async () => {
      await loadTracking();
      const result = await resumeDutyIfNeeded().catch(() => 'running' as const);
      if (result === 'permission-lost') {
        Alert.alert(
          'Duty stopped / Duty band ho gayi',
          'Location "Allow all the time" was turned off, so duty stopped. Start duty again.',
        );
      }
      if (getTracking().onDuty) connectRiderSocket();
    })();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && getTracking().onDuty) {
        connectRiderSocket();
        void flushPings();
      } else if (state === 'background') {
        disconnectRiderSocket();
      }
    });
    return () => {
      sub.remove();
      disconnectRiderSocket();
    };
  }, []);

  useEffect(() => {
    if (online && getTracking().onDuty) void flushPings();
  }, [online]);

  return null;
}
