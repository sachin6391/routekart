import { logger } from '../lib/logger';
import { RiderModel } from '../models';
import * as liveStore from './live-store';
import { publishRiderStatus } from './rider-live.service';

/** A rider on duty with no ping for this long is marked offline. */
export const STALE_AFTER_MS = 2 * 60_000;

async function markOffline(businessId: string, riderId: string): Promise<void> {
  await RiderModel.updateOne({ _id: riderId, businessId }, { status: 'offline' });
  // Always leave the stale list, even if the rider no longer exists, or it would come back every run.
  await liveStore.setOffline(businessId, riderId);
  await publishRiderStatus(businessId, riderId, 'offline');
}

/**
 * Marks riders whose last ping is older than 2 minutes as offline. Runs every 60 s as a BullMQ
 * job. Works from Redis, so every MongoDB query still names one business.
 */
export async function markStaleRidersOffline(now = Date.now()): Promise<number> {
  const cutoff = now - STALE_AFTER_MS;
  let count = 0;
  for (const { businessId, riderId } of await liveStore.findStale(cutoff)) {
    // A ping may have arrived since the list was read.
    const last = await liveStore.lastActiveAt(businessId, riderId);
    if (last === null || last > cutoff) continue;
    await markOffline(businessId, riderId);
    count++;
  }
  if (count > 0) logger.info(`[stale-riders] marked ${count} rider(s) offline`);
  return count;
}
