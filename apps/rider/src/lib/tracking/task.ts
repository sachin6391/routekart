import type { LocationPing } from '@routekart/shared';
import * as Battery from 'expo-battery';
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { errorMessage } from '../api-error';
import { step, type Fix } from './adaptive';
import { onWatchedLocations } from './expo-go-updates';
import { LOCATION_TASK, startLocationUpdates, stopLocationUpdates } from './location-updates';
import { queueAndSend } from './sender';
import { loadTracking, updateTracking } from './tracking-store';

/**
 * The background location task. Imported by the app entry (index.ts) so it is defined at
 * module load: when Android starts the app in the background only to deliver locations, no
 * screen is mounted and this is all that runs.
 */

function toFix(location: LocationObject): Fix {
  const { latitude, longitude, speed, accuracy, heading } = location.coords;
  return {
    lat: latitude,
    lng: longitude,
    speed: speed !== null && speed >= 0 ? speed : null,
    accuracy: accuracy ?? null,
    heading: heading !== null && heading >= 0 && heading <= 360 ? heading : null,
    at: location.timestamp,
  };
}

/** 0–100, or null when the phone does not say. */
async function readBattery(): Promise<number | null> {
  try {
    const level = await Battery.getBatteryLevelAsync();
    return level >= 0 ? Math.round(level * 100) : null;
  } catch {
    return null;
  }
}

function toPing(fix: Fix, battery: number | null): LocationPing {
  return {
    lat: fix.lat,
    lng: fix.lng,
    speed: fix.speed,
    heading: fix.heading,
    accuracy: fix.accuracy,
    battery,
    recordedAt: new Date(fix.at).toISOString(),
  };
}

export async function handleLocations(locations: LocationObject[]): Promise<void> {
  const tracking = await loadTracking();
  if (!tracking.onDuty) {
    // Left over from before a logout or a crash: nobody wants these updates.
    await stopLocationUpdates();
    return;
  }

  const fixes = locations.map(toFix).sort((a, b) => a.at - b.at);
  const last = fixes[fixes.length - 1];
  if (!last) return;

  const result = step(tracking.adaptive, fixes);
  await updateTracking({ adaptive: result.state, lastFixAt: last.at });
  if (result.modeChanged) await startLocationUpdates(result.state.mode);

  const battery = await readBattery();
  await queueAndSend(result.send.map((fix) => toPing(fix, battery)));
}

async function handleSafely(locations: LocationObject[]): Promise<void> {
  try {
    await handleLocations(locations);
  } catch (err) {
    await updateTracking({ lastError: errorMessage(err) }).catch(() => undefined);
  }
}

TaskManager.defineTask<{ locations: LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    await updateTracking({ lastError: error.message });
    return;
  }
  await handleSafely(data.locations);
});

onWatchedLocations((locations) => void handleSafely(locations));
