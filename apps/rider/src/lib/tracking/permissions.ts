import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Permission steps for duty, asked one at a time:
 * 1. location while using the app, 2. location "all the time" (after we explain why),
 * 3. GPS switched on, 4. (Android 13+) notifications, so the "duty on" notification shows.
 */
export type ForegroundResult = 'granted' | 'denied' | 'blocked';

export async function requestForegroundLocation(): Promise<ForegroundResult> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'blocked';
  const asked = await Location.requestForegroundPermissionsAsync();
  if (asked.granted) return 'granted';
  return asked.canAskAgain ? 'denied' : 'blocked';
}

export async function hasBackgroundLocation(): Promise<boolean> {
  return (await Location.getBackgroundPermissionsAsync()).granted;
}

/** On Android 11+ this opens the app's location page in Settings ("Allow all the time"). */
export async function requestBackgroundLocation(): Promise<boolean> {
  return (await Location.requestBackgroundPermissionsAsync()).granted;
}

/** Asks Android to switch location on (a system dialog). False if it stays off. */
export async function ensureGpsOn(): Promise<boolean> {
  if (await Location.hasServicesEnabledAsync()) return true;
  if (Platform.OS !== 'android') return false;
  try {
    await Location.enableNetworkProviderAsync();
  } catch {
    return false;
  }
  return Location.hasServicesEnabledAsync();
}

/** Android 13+: without this the duty notification is hidden. Tracking works either way. */
export async function requestNotifications(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
    () => undefined,
  );
}
