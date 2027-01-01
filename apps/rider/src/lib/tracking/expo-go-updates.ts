import { isRunningInExpoGo } from 'expo';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

/**
 * Expo Go on Android never delivers background location updates, and gives no error. For trying
 * the app there, location is watched only while the app is open. Real builds do not use this.
 */
export const USE_FOREGROUND_WATCH = Platform.OS === 'android' && isRunningInExpoGo();

type Handler = (locations: Location.LocationObject[]) => void;

let handler: Handler | null = null;
let subscription: Location.LocationSubscription | null = null;
/** Goes up on every start and stop, so a start that finishes late knows it was replaced. */
let run = 0;

/** Set by task.ts, so watched locations take the same path as background ones. */
export function onWatchedLocations(next: Handler): void {
  handler = next;
}

export const isWatching = (): boolean => subscription !== null;

export function stopWatch(): void {
  run += 1;
  subscription?.remove();
  subscription = null;
}

/** Starts watching, replacing any earlier watch. */
export async function startWatch(options: Location.LocationOptions): Promise<void> {
  stopWatch();
  const mine = run;
  const next = await Location.watchPositionAsync(options, (location) => handler?.([location]));
  if (mine === run) subscription = next;
  else next.remove();
}
