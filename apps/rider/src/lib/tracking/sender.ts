import type { LocationIngestResult, LocationPing } from '@routekart/shared';
import { apiFetch } from '../api-client';
import { errorMessage } from '../api-error';
import { addPings, countPings, peekPings, removePings } from './ping-buffer';
import { canUseSocket, emitPings } from './rider-socket';
import { getTracking, updateTracking } from './tracking-store';

/** Pings per request: small, so one request never takes long on a weak network. */
const BATCH_SIZE = 50;
/** Batches per flush, so a big backlog does not keep the background task busy for long. */
const MAX_BATCHES_PER_FLUSH = 4;

let flushing: Promise<void> | null = null;

async function sendBatch(batch: LocationPing[]): Promise<LocationIngestResult> {
  if (canUseSocket()) {
    try {
      return await emitPings(batch);
    } catch {
      // Fall through to HTTP.
    }
  }
  return apiFetch<LocationIngestResult>('/me/locations', {
    method: 'POST',
    body: { pings: batch },
  });
}

/**
 * The API ignores pings from riders it thinks are off duty: for example after 2 minutes without
 * internet, the stale-riders job marks the rider offline. If the phone is still on duty, say
 * so again and resend, so the points from the gap are not lost.
 */
async function sendOnDuty(batch: LocationPing[]): Promise<LocationIngestResult> {
  const result = await sendBatch(batch);
  if (!result.reasons.off_duty || !getTracking().onDuty) return result;
  await apiFetch('/me/duty/start', { method: 'POST' });
  return sendBatch(batch);
}

async function flushNow(): Promise<void> {
  for (let i = 0; i < MAX_BATCHES_PER_FLUSH; i++) {
    const batch = await peekPings(BATCH_SIZE);
    if (batch.length === 0) return;
    try {
      await sendOnDuty(batch);
    } catch (err) {
      // Keep them for the next try. A 401 that cannot be refreshed ends the session, and the
      // session-ended handler stops tracking and clears the buffer.
      await updateTracking({ lastError: errorMessage(err), pending: await countPings() });
      return;
    }
    const left = await removePings(batch);
    await updateTracking({ lastSentAt: Date.now(), pending: left, lastError: null });
  }
}

/** Sends buffered pings, oldest first. Calls made while one is running share it. */
export function flushPings(): Promise<void> {
  flushing ??= flushNow().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Buffers new pings first (so nothing is lost if sending fails), then tries to send. */
export async function queueAndSend(pings: LocationPing[]): Promise<void> {
  if (pings.length > 0) await updateTracking({ pending: await addPings(pings) });
  await flushPings();
}
