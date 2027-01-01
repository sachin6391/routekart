import {
  isFinalStatus,
  trackingTokenSchema,
  type OrderStatus,
  type PublicTracking,
  type TrackingPoint,
} from '@routekart/shared';
import { AppError } from '../lib/errors';
import { BusinessModel, OrderModel, RiderModel, UserModel } from '../models';
import type { OrderDocument } from '../models/order.model';
import type { RiderDocument } from '../models/rider.model';
import { estimateEta } from './eta.service';
import * as liveStore from './live-store';

/** The same answer for a malformed and an unknown token, so nothing can be learned from it. */
export const trackingNotFound = (): AppError => new AppError(404, 'NOT_FOUND', 'Not found');

/**
 * The order behind a tracking link. The token is the only key the customer has, so (like login)
 * this one lookup is not scoped by businessId; every query after it uses the order's businessId.
 */
export async function findOrderByToken(token: string): Promise<OrderDocument | null> {
  if (!trackingTokenSchema.safeParse(token).success) return null;
  return OrderModel.findOne({ trackingToken: token });
}

const firstName = (name: string | undefined): string => name?.trim().split(/\s+/)[0] ?? 'Rider';

function toPoint(coordinates: number[] | undefined): TrackingPoint | null {
  const [lng, lat] = coordinates ?? [];
  return lat !== undefined && lng !== undefined ? { lat, lng } : null;
}

async function findRider(order: OrderDocument): Promise<RiderDocument | null> {
  if (!order.riderId) return null;
  return RiderModel.findOne({ _id: order.riderId, businessId: order.businessId });
}

async function riderFirstName(order: OrderDocument, rider: RiderDocument | null) {
  if (!rider) return null;
  const user = await UserModel.findOne({ _id: rider.userId, businessId: order.businessId });
  return { firstName: firstName(user?.name) };
}

/** Latest position from Redis; MongoDB's lastLocation (at most 30 s old) if Redis has none or is down. */
async function riderLocation(
  order: OrderDocument,
  rider: RiderDocument | null,
): Promise<PublicTracking['riderLocation']> {
  if (order.status !== 'OUT_FOR_DELIVERY' || !rider) return null;
  const live = await liveStore.readLiveOrNull(rider.id as string);
  if (
    live &&
    live.businessId === order.businessId.toString() &&
    live.lat !== undefined &&
    live.lng !== undefined
  ) {
    return {
      lat: live.lat,
      lng: live.lng,
      recordedAt: live.recordedAt ?? new Date().toISOString(),
    };
  }
  const point = toPoint(rider.lastLocation?.coordinates);
  return point && rider.lastSeenAt
    ? { ...point, recordedAt: rider.lastSeenAt.toISOString() }
    : null;
}

/** Only safe fields: no customer phone or address, no items, no amount, no OTP, no user ids. */
export async function buildPublicTracking(order: OrderDocument): Promise<PublicTracking> {
  const [business, rider] = await Promise.all([
    BusinessModel.findOne({ _id: order.businessId }),
    findRider(order),
  ]);
  const [riderInfo, location] = await Promise.all([
    riderFirstName(order, rider),
    riderLocation(order, rider),
  ]);
  const destination = toPoint(order.customer?.location?.coordinates);

  return {
    orderNo: order.orderNo,
    status: order.status,
    business: { name: business?.name ?? '', phone: business?.phone ?? '' },
    history: order.statusHistory.map((h) => ({
      status: h.to as OrderStatus,
      at: h.at.toISOString(),
    })),
    rider: riderInfo,
    riderLocation: location,
    destination,
    eta: location && destination ? estimateEta(location, destination) : null,
  };
}

export async function getPublicTracking(token: string): Promise<PublicTracking> {
  const order = await findOrderByToken(token);
  if (!order) throw trackingNotFound();
  return buildPublicTracking(order);
}

export const isTrackingClosed = (order: OrderDocument): boolean => isFinalStatus(order.status);
