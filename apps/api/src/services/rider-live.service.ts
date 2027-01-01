import type { RiderLiveUpdate, RiderStatus } from '@routekart/shared';
import { emitRiderStatus, emitRiderUpdate } from '../lib/realtime';
import { OrderModel, RiderModel, UserModel } from '../models';
import * as liveStore from './live-store';
import type { LiveState } from './live-store';

/**
 * The rider's live state from Redis. If Redis has none (first use, expired, or flushed), it is
 * rebuilt from MongoDB. Null if the rider does not exist in this business.
 */
export async function loadLiveState(
  businessId: string,
  riderId: string,
): Promise<LiveState | null> {
  const cached = await liveStore.readLive(riderId);
  if (cached && cached.businessId === businessId) return cached;

  const rider = await RiderModel.findOne({ _id: riderId, businessId });
  if (!rider) return null;
  const user = await UserModel.findOne({ _id: rider.userId, businessId });
  const state = { businessId, name: user?.name ?? '', status: rider.status };
  await liveStore.saveStatus(riderId, state);
  await rebuildDeliveries(businessId, riderId);
  return state;
}

/** The rider's OUT_FOR_DELIVERY orders, for live tracking pages (Redis was empty). */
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

/**
 * Call after rider.status changed in MongoDB: mirrors it into Redis, takes an offline rider
 * out of the GEO index, and tells the dashboard and the rider.
 */
export async function publishRiderStatus(
  businessId: string,
  riderId: string,
  status: RiderStatus,
  name?: string,
): Promise<void> {
  const current = await loadLiveState(businessId, riderId);
  if (!current) return;
  const state: LiveState = { ...current, status, name: name ?? current.name };
  await liveStore.saveStatus(riderId, state);
  if (status === 'offline') await liveStore.setOffline(businessId, riderId);
  emitRiderUpdate(businessId, toLiveUpdate(riderId, state));
  emitRiderStatus(riderId, status);
}
