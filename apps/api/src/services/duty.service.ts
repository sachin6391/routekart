import type { RiderStatus } from '@routekart/shared';
import { logger } from '../lib/logger';
import { RiderModel, UserModel } from '../models';
import * as liveStore from './live-store';
import { findRiderForUser } from './rider.service';
import { publishRiderStatus } from './rider-live.service';

export interface DutyResult {
  riderId: string;
  status: RiderStatus;
}

async function setStatus(businessId: string, riderId: string, status: RiderStatus): Promise<void> {
  await RiderModel.updateOne({ _id: riderId, businessId }, { status, lastSeenAt: new Date() });
}

/** The rider starts work: available, and watched by the stale-riders job from now on. */
export async function startDuty(businessId: string, userId: string): Promise<DutyResult> {
  const rider = await findRiderForUser(businessId, userId);
  const riderId = rider.id as string;
  const user = await UserModel.findOne({ _id: userId, businessId });
  await setStatus(businessId, riderId, 'available');
  await publishRiderStatus(businessId, riderId, 'available', user?.name);
  try {
    await liveStore.markActive(businessId, riderId, Date.now());
  } catch (err) {
    // Redis is down: the first ping after it is back puts the rider on the list.
    logger.error({ err }, `[duty] could not watch rider ${riderId} for missing pings`);
  }
  return { riderId, status: 'available' };
}

/** The rider stops work: offline, and out of the GEO index (no nearest-rider matches). */
export async function stopDuty(businessId: string, userId: string): Promise<DutyResult> {
  const rider = await findRiderForUser(businessId, userId);
  const riderId = rider.id as string;
  await setStatus(businessId, riderId, 'offline');
  await publishRiderStatus(businessId, riderId, 'offline');
  return { riderId, status: 'offline' };
}
