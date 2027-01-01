import { useEffect, useState, useSyncExternalStore } from 'react';
import * as Location from 'expo-location';
import { isUpdating } from '@/lib/tracking/location-updates';
import { getTracking, loadTracking, subscribeTracking } from '@/lib/tracking/tracking-store';

/** Duty and tracking state, updated live as the background task works. */
export function useTracking() {
  useEffect(() => {
    void loadTracking();
  }, []);
  return useSyncExternalStore(subscribeTracking, getTracking);
}

/** The current time, updated every `ms`, for "last sent 20 s ago". */
export function useNow(ms = 1000): number {
  return useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, ms);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / ms) * ms,
  );
}

/** Whether location updates are really running and location is switched on, checked every 5 s. */
export function useGpsStatus(onDuty: boolean): { running: boolean; servicesOn: boolean } {
  const [status, setStatus] = useState({ running: false, servicesOn: true });
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const [running, servicesOn] = await Promise.all([
        isUpdating().catch(() => false),
        Location.hasServicesEnabledAsync().catch(() => true),
      ]);
      if (!cancelled) setStatus({ running, servicesOn });
    };
    void check();
    const id = setInterval(() => void check(), 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [onDuty]);
  return status;
}
