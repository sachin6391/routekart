import { isFinalStatus, type OrderStatus } from '@routekart/shared';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { closeTrackRoom, emitOrderUpdate, emitTrackStatus } from '../lib/realtime';
import { BusinessModel } from '../models';
import type { OrderDocument } from '../models/order.model';
import * as liveStore from './live-store';
import { queueNotification } from './notification.service';
import { queueRouteRecompute } from './route.service';
import { markLiveOutOfDate } from './rider-live.service';
import { buildPublicTracking } from './tracking.service';

/**
 * What happens after an order change is committed: Redis cache of the rider's deliveries,
 * the customer SMS, and the tracking page. None of it may fail the request that changed the
 * order, so errors are logged and swallowed.
 */

export const trackUrl = (token: string): string => `${env.WEB_URL}/track/${token}`;

function destinationOf(order: OrderDocument): liveStore.Delivery['destination'] {
  const [lng, lat] = order.customer?.location?.coordinates ?? [];
  return lat !== undefined && lng !== undefined ? { lat, lng } : null;
}

async function syncDeliveryCache(order: OrderDocument, from: OrderStatus): Promise<void> {
  const riderId = order.riderId?.toString();
  if (!riderId) return;
  try {
    if (order.status === 'OUT_FOR_DELIVERY') {
      await liveStore.addDelivery(riderId, {
        orderId: order.id as string,
        destination: destinationOf(order),
      });
    } else if (from === 'OUT_FOR_DELIVERY') {
      await liveStore.removeDelivery(riderId, order.id as string);
    }
  } catch (err) {
    markLiveOutOfDate(riderId);
    throw err;
  }
}

async function sendOnTheWay(order: OrderDocument, otp: string): Promise<void> {
  const to = order.customer?.phone;
  if (!order.trackingToken || !to) return;
  const business = await BusinessModel.findOne({ _id: order.businessId });
  await queueNotification({
    kind: 'out-for-delivery',
    to,
    orderNo: order.orderNo,
    businessName: business?.name ?? 'your shop',
    trackUrl: trackUrl(order.trackingToken),
    otp,
  });
}

async function updateTrackingPage(order: OrderDocument): Promise<void> {
  emitTrackStatus(order.id as string, await buildPublicTracking(order));
  if (isFinalStatus(order.status)) closeTrackRoom(order.id as string);
}

async function safely(what: string, order: OrderDocument, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    logger.error({ err }, `[order-effects] ${what} failed for ${order.orderNo}`);
  }
}

export interface StatusChangeExtras {
  /**
   * The new plain OTP, only when the order just went OUT_FOR_DELIVERY. It goes into the
   * notification job and nowhere else.
   */
  otp?: string;
  /** The rider the order had before the change (it is gone from `order` after an unassign). */
  previousRiderId?: string;
}

export async function afterStatusChange(
  order: OrderDocument,
  from: OrderStatus,
  { otp, previousRiderId }: StatusChangeExtras = {},
): Promise<void> {
  emitOrderUpdate(order.businessId.toString(), {
    orderId: order.id as string,
    orderNo: order.orderNo,
    status: order.status,
  });
  await safely('delivery cache', order, () => syncDeliveryCache(order, from));
  if (otp) await safely('notification', order, () => sendOnTheWay(order, otp));
  await safely('tracking page', order, () => updateTrackingPage(order));
  await safely('route', order, () => refreshRoutes(order, previousRiderId));
}

/** The rider's visiting order changes with their orders: recompute it (debounced). */
async function refreshRoutes(order: OrderDocument, previousRiderId?: string): Promise<void> {
  const businessId = order.businessId.toString();
  const riders = new Set([order.riderId?.toString(), previousRiderId]);
  for (const riderId of riders) if (riderId) await queueRouteRecompute(businessId, riderId);
}
