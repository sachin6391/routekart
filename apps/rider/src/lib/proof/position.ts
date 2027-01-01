import * as Location from 'expo-location';
import { ApiError } from '@/lib/api-error';
import { requestForegroundLocation } from '@/lib/tracking/permissions';

const FIX_TIMEOUT_MS = 15_000;
/** A last known position this recent is good enough if a fresh fix takes too long. */
const LAST_KNOWN_MAX_AGE_MS = 2 * 60_000;

export interface Position {
  lat: number;
  lng: number;
}

const noLocation = (message: string) => new ApiError(0, 'NO_LOCATION', message);

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/**
 * Where the rider is right now, sent with the delivery so the shop can see it happened at the
 * customer's door. A fresh GPS fix, or a recent last known position if the fix is slow.
 */
export async function currentPosition(): Promise<Position> {
  if ((await requestForegroundLocation()) !== 'granted')
    throw noLocation('Allow location to deliver.\nDeliver karne ke liye location allow karo.');

  const fresh = await withTimeout(
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
    FIX_TIMEOUT_MS,
  );
  const fix =
    fresh ??
    (await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS }).catch(() => null));
  if (!fix)
    throw noLocation(
      'Could not get your location. Switch on GPS and try again.\nGPS on karke dobara try karo.',
    );
  return { lat: fix.coords.latitude, lng: fix.coords.longitude };
}
