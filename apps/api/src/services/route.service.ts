import type { OrderStatus, RiderRoute, RouteStop } from '@routekart/shared';
import { notFound } from '../lib/errors';
import type { LatLng } from '../lib/geo';
import { logger } from '../lib/logger';
import { emitRiderRoute } from '../lib/realtime';
import { istToday } from '../lib/time';
import { BusinessModel, OrderModel, RiderModel, RouteModel } from '../models';
import type { OrderDocument } from '../models/order.model';
import type { RouteDocument } from '../models/route.model';
import { getMatrix } from './distance/matrix.service';
import type { DistanceMatrix } from './distance/types';
import * as liveStore from './live-store';
import { planRoute } from './route/optimize';

/**
 * A rider's route: the order to visit their active orders in, with an ETA for each stop.
 * Computed with the distance matrix and planRoute (nearest neighbour + 2-opt), saved in the
 * `routes` collection (one document per rider per day), and recomputed 30 s after the
 * rider's orders change (debounced, so five quick changes cost one computation).
 */

const ACTIVE: readonly OrderStatus[] = ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];
const ON_THE_ROAD: readonly OrderStatus[] = ['PICKED_UP', 'OUT_FOR_DELIVERY'];
/** Minutes at each door (parking, handing over, collecting cash), added to later ETAs. */
export const STOP_MINUTES = 2;

// ---------- debounced recompute (queue set by jobs/routes.job.ts) ----------

type EnqueueRoute = (businessId: string, riderId: string) => Promise<void>;
let enqueue: EnqueueRoute | null = null;

export function setRouteQueue(next: EnqueueRoute | null): void {
  enqueue = next;
}

/** Asks for a recompute in 30 s. Without a queue (tests), GET /…/route recomputes when stale. */
export async function queueRouteRecompute(businessId: string, riderId: string): Promise<void> {
  if (!enqueue) return;
  try {
    await enqueue(businessId, riderId);
  } catch (err) {
    logger.error({ err }, `[route] could not queue a recompute for rider ${riderId}`);
  }
}

// ---------- inputs ----------

function pinOf(order: OrderDocument): LatLng | null {
  const [lng, lat] = order.customer?.location?.coordinates ?? [];
  return lat !== undefined && lng !== undefined ? { lat, lng } : null;
}

async function activeOrders(businessId: string, riderId: string): Promise<OrderDocument[]> {
  return OrderModel.find({ businessId, riderId, status: { $in: ACTIVE } }).sort({ createdAt: 1 });
}

/** Which orders, in which status: if this changes, the saved route is out of date. */
function signatureOf(orders: OrderDocument[]): string {
  return orders
    .map((o) => `${o.id as string}:${o.status}`)
    .sort()
    .join(',');
}

/**
 * Where the route starts. Nothing picked up yet: the rider still has to come to the shop, so
 * the route starts there. Otherwise from the rider's live location (the shop if unknown).
 */
async function startPoint(
  businessId: string,
  riderId: string,
  orders: OrderDocument[],
): Promise<RiderRoute['start']> {
  const business = await BusinessModel.findOne({ _id: businessId });
  const [shopLng, shopLat] = business?.location?.coordinates ?? [0, 0];
  const shop = { lat: shopLat ?? 0, lng: shopLng ?? 0, kind: 'shop' as const };
  if (!orders.some((o) => ON_THE_ROAD.includes(o.status))) return shop;
  const live = await liveStore.readLiveOrNull(riderId);
  if (live && live.businessId === businessId && live.lat !== undefined && live.lng !== undefined)
    return { lat: live.lat, lng: live.lng, kind: 'rider' };
  return shop;
}

// ---------- computing ----------

interface Planned {
  stops: RouteStop[];
  totalDistanceKm: number;
  totalMinutes: number;
  source: DistanceMatrix['source'];
}

async function plan(start: LatLng, orders: OrderDocument[]): Promise<Planned> {
  const withPin = orders.flatMap((o) => {
    const pin = pinOf(o);
    return pin ? [{ order: o, pin }] : [];
  });
  const withoutPin = orders.filter((o) => !pinOf(o));
  const matrix = await getMatrix([start, ...withPin.map((s) => s.pin)]);
  const visit = planRoute(matrix.distances); // indices 1..n into the matrix

  const stops: RouteStop[] = [];
  let metres = 0;
  let seconds = 0;
  let from = 0;
  visit.forEach((index, i) => {
    const stop = withPin[index - 1];
    if (!stop) return;
    metres += matrix.distances[from]?.[index] ?? 0;
    seconds += matrix.durations[from]?.[index] ?? 0;
    from = index;
    stops.push({
      orderId: stop.order.id as string,
      orderNo: stop.order.orderNo,
      seq: i + 1,
      lat: stop.pin.lat,
      lng: stop.pin.lng,
      etaMinutes: Math.max(1, Math.round(seconds / 60 + i * STOP_MINUTES)),
    });
  });
  // Orders without a pin go last; the rider finds them by the address.
  for (const order of withoutPin) {
    stops.push({
      orderId: order.id as string,
      orderNo: order.orderNo,
      seq: stops.length + 1,
      lat: null,
      lng: null,
      etaMinutes: null,
    });
  }
  return {
    stops,
    totalDistanceKm: Math.round(metres / 100) / 10,
    totalMinutes: Math.round(seconds / 60 + withPin.length * STOP_MINUTES),
    source: matrix.source,
  };
}

function toRiderRoute(doc: RouteDocument): RiderRoute {
  return {
    riderId: doc.riderId.toString(),
    start: {
      lat: doc.start?.lat ?? 0,
      lng: doc.start?.lng ?? 0,
      kind: doc.start?.kind ?? 'shop',
    },
    stops: doc.stops.map((s) => ({
      orderId: s.orderId.toString(),
      orderNo: s.orderNo,
      seq: s.seq,
      lat: s.lat ?? null,
      lng: s.lng ?? null,
      etaMinutes: s.etaMinutes ?? null,
    })),
    totalDistanceKm: doc.totalDistanceKm,
    totalMinutes: doc.totalMinutes,
    distanceSource: doc.distanceSource,
    computedAt: doc.computedAt.toISOString(),
  };
}

/** Computes and saves the rider's route for today, and tells the rider and the dashboard. */
export async function computeRoute(businessId: string, riderId: string): Promise<RiderRoute> {
  const orders = await activeOrders(businessId, riderId);
  const start = await startPoint(businessId, riderId, orders);
  const planned = await plan(start, orders);
  const doc = await RouteModel.findOneAndUpdate(
    { businessId, riderId, date: istToday() },
    {
      $set: {
        start,
        stops: planned.stops,
        totalDistanceKm: planned.totalDistanceKm,
        totalMinutes: planned.totalMinutes,
        distanceSource: planned.source,
        computedAt: new Date(),
        signature: signatureOf(orders),
      },
    },
    { upsert: true, new: true },
  );
  const route = toRiderRoute(doc);
  emitRiderRoute(businessId, riderId);
  return route;
}

/** The saved route, recomputed first if the rider's orders changed since it was made. */
export async function getRoute(businessId: string, riderId: string): Promise<RiderRoute> {
  const rider = await RiderModel.exists({ _id: riderId, businessId });
  if (!rider) throw notFound('Rider');
  const [saved, orders] = await Promise.all([
    RouteModel.findOne({ businessId, riderId, date: istToday() }),
    activeOrders(businessId, riderId),
  ]);
  if (saved && saved.signature === signatureOf(orders)) return toRiderRoute(saved);
  return computeRoute(businessId, riderId);
}
