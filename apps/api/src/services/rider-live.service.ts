import type { RiderLiveUpdate, RiderStatus } from '@routekart/shared';
import { logger } from '../lib/logger';
import { emitRiderStatus, emitRiderUpdate } from '../lib/realtime';
import { OrderModel, RiderModel, UserModel } from '../models';
import * as liveStore from './live-store';
import type { LiveState } from './live-store';

/**
 * Riders whose status or deliveries changed while Redis was down, so what Redis holds for them
 * is out of date. Their next loadLiveState rebuilds it from MongoDB.
 */
const outOfDate = new Set<string>();

export function markLiveOutOfDate(riderId: string): void {
  outOfDate.add(riderId);
}

/**
 * The rider's live state from Redis. If Redis has none (first use, expired, or flushed), it is
 * rebuilt from MongoDB. Null if the rider does not exist in this business. Throws if Redis is down.
 */
export async function loadLiveState(
  businessId: string,
  riderId: string,
): Promise<LiveState | null> {
  const cached = await liveStore.readLive(riderId);
  const own = cached?.businessId === businessId ? cached : null;
  if (own && !outOfDate.has(riderId)) return own;

  const rider = await RiderModel.findOne({ _id: riderId, businessId });
  if (!rider) return null;
  const user = await UserModel.findOne({ _id: rider.userId, businessId });
  const state = { ...own, businessId, name: user?.name ?? '', status: rider.status };
  await liveStore.saveStatus(riderId, state);
  await rebuildDeliveries(businessId, riderId);
  outOfDate.delete(riderId);
  return state;
}

/** The rider's OUT_FOR_DELIVERY orders, for live tracking pages (Redis was empty or out of date). */
async function rebuildDeliveries(businessId: string, riderId: string): Promise<void> {
  const orders = await OrderModel.find(
    { businessId, riderId, status: 'OUT_FOR_DELIVERY' },
    { 'customer.location': 1 },
  );
  await liveStore.setDeliveries(
    riderId,
    orders.map((o) => {
      const [lng, lat] = o.customer?.location?.coordinates ?? [];
      return {
        orderId: o.id as string,
        destination: lat !== undefined && lng !== undefined ? { lat, lng } : null,
      };
    }),
  );
}

export function toLiveUpdate(riderId: string, state: LiveState): RiderLiveUpdate {
  return {
    riderId,
    name: state.name,
    status: state.status,
    lat: state.lat ?? null,
    lng: state.lng ?? null,
    speed: state.speed ?? null,
    battery: state.battery ?? null,
    recordedAt: state.recordedAt ?? null,
  };
}

/** Mirrors a status into Redis. Null if the rider does not exist in this business. */
async function saveLiveStatus(
  businessId: string,
  riderId: string,
  status: RiderStatus,
  name?: string,
): Promise<LiveState | null> {
  const current = await loadLiveState(businessId, riderId);
  if (!current) return null;
  const state: LiveState = { ...current, status, name: name ?? current.name };
  await liveStore.saveStatus(riderId, state);
  if (status === 'offline') await liveStore.setOffline(businessId, riderId);
  return state;
}

/**
 * Call after rider.status changed in MongoDB: mirrors it into Redis, takes an offline rider
 * out of the GEO index, and tells the dashboard and the rider. The change is already saved, so
 * Redis being down does not fail it.
 */
export async function publishRiderStatus(
  businessId: string,
  riderId: string,
  status: RiderStatus,
  name?: string,
): Promise<void> {
  try {
    const state = await saveLiveStatus(businessId, riderId, status, name);
    if (!state) return;
    emitRiderUpdate(businessId, toLiveUpdate(riderId, state));
  } catch (err) {
    logger.error({ err }, `[rider-live] could not save the status of rider ${riderId} in Redis`);
    markLiveOutOfDate(riderId);
  }
  emitRiderStatus(riderId, status);
}
