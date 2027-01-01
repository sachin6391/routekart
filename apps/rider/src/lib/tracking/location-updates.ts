import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import type { TrackingMode } from './adaptive';
import { isWatching, startWatch, stopWatch, USE_FOREGROUND_WATCH } from './expo-go-updates';

export const LOCATION_TASK = 'routekart-background-location';

const FOREGROUND_SERVICE: Location.LocationTaskServiceOptions = {
  notificationTitle: 'RouteKart: duty on',
  notificationBody: 'Sharing your location with your shop while you are on duty.',
  notificationColor: '#1D4ED8',
  // Keep tracking if the rider swipes the app away; Stop duty ends it.
  killServiceOnDestroy: false,
};

/** Location request per mode. No distance filter: see adaptive.ts for why. */
const MODE_OPTIONS: Record<TrackingMode, Location.LocationTaskOptions> = {
  moving: {
    accuracy: Location.Accuracy.High,
    timeInterval: 5_000,
    distanceInterval: 0,
  },
  still: {
    // Wi-Fi and cell towers are enough when standing still, and much cheaper than GPS.
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 60_000,
    distanceInterval: 0,
  },
};

/**
 * Starts (or, if already running, restarts with new options) background location updates.
 * Called on duty start and only when the mode changes, never on every ping.
 */
export async function startLocationUpdates(mode: TrackingMode): Promise<void> {
  if (USE_FOREGROUND_WATCH) return startWatch(MODE_OPTIONS[mode]);
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    ...MODE_OPTIONS[mode],
    foregroundService: FOREGROUND_SERVICE,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
  });
}

export async function isUpdating(): Promise<boolean> {
  if (USE_FOREGROUND_WATCH) return isWatching();
  if (!(await TaskManager.isTaskRegisteredAsync(LOCATION_TASK))) return false;
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}

export async function stopLocationUpdates(): Promise<void> {
  if (USE_FOREGROUND_WATCH) return stopWatch();
  if (await isUpdating()) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}
