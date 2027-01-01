import { apiFetch, onSessionExpired } from '../api-client';
import { INITIAL_ADAPTIVE } from './adaptive';
import { isUpdating, startLocationUpdates, stopLocationUpdates } from './location-updates';
import { clearPings } from './ping-buffer';
import { hasBackgroundLocation } from './permissions';
import { connectRiderSocket, disconnectRiderSocket } from './rider-socket';
import { flushPings } from './sender';
import { getTracking, loadTracking, resetTracking, updateTracking } from './tracking-store';

/**
 * Start duty: tell the API first (so the first pings are accepted), then start GPS.
 * If GPS cannot start, duty is stopped again on the API.
 */
export async function startDuty(): Promise<void> {
  await apiFetch('/me/duty/start', { method: 'POST' });
  await clearPings();
  await updateTracking({
    onDuty: true,
    adaptive: INITIAL_ADAPTIVE,
    lastError: null,
    pending: 0,
    lastSentAt: null,
    lastFixAt: null,
  });
  try {
    await startLocationUpdates('moving');
  } catch (err) {
    await resetTracking();
    await apiFetch('/me/duty/stop', { method: 'POST' }).catch(() => undefined);
    throw err;
  }
  connectRiderSocket();
}

export interface StopResult {
  /** False if the API could not be told (no internet); it marks the rider offline in ~2 min. */
  serverTold: boolean;
}

/**
 * Stop duty (also on logout): GPS off, last pings sent if possible, the API told, buffer cleared.
 * With `notifyServer: false` (the session already ended) nothing is sent.
 */
export async function stopDuty({ notifyServer = true } = {}): Promise<StopResult> {
  await stopLocationUpdates().catch(() => undefined);
  let serverTold = false;
  if (notifyServer) {
    await flushPings().catch(() => undefined);
    serverTold = await apiFetch('/me/duty/stop', { method: 'POST' })
      .then(() => true)
      .catch(() => false);
  }
  disconnectRiderSocket();
  await clearPings();
  await resetTracking();
  return { serverTold };
}

export type ResumeResult = 'not-on-duty' | 'running' | 'resumed' | 'permission-lost';

/**
 * On app start: if the rider was on duty but updates stopped (phone restarted, app updated,
 * killed by the system), start them again, as long as "all the time" is still allowed.
 */
export async function resumeDutyIfNeeded(): Promise<ResumeResult> {
  const tracking = await loadTracking();
  if (!tracking.onDuty) return 'not-on-duty';
  if (await isUpdating()) return 'running';
  if (!(await hasBackgroundLocation())) {
    await stopDuty();
    return 'permission-lost';
  }
  await startLocationUpdates(tracking.adaptive.mode);
  await apiFetch('/me/duty/start', { method: 'POST' }).catch(() => undefined);
  return 'resumed';
}

export const isOnDuty = (): boolean => getTracking().onDuty;

// The refresh token was refused: the rider must log in again, so tracking stops right here,
// also when only the background task is running.
onSessionExpired(() => {
  void stopDuty({ notifyServer: false });
});
