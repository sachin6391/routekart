import { InvalidTransitionError, type RiderSuggestion } from '@routekart/shared';
import { AppError, conflict, notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { emitOrderUpdate } from '../lib/realtime';
import { BusinessModel, OrderModel, RiderModel } from '../models';
import type { OrderDocument } from '../models/order.model';
import { getMatrix } from './distance/matrix.service';
import * as liveStore from './live-store';
import { assignOrder, type Actor } from './order.service';
import type { AutoAssignJob } from './auto-assign-queue';
import { settingsOf } from './settings.service';
import { STALE_AFTER_MS } from './stale-riders.service';

/**
 * Nearest-rider assignment.
 *
 * Candidates: on-duty riders of the shop (available or busy) who sent a ping in the last
 * 2 minutes, are within `assignRadiusKm` of the shop (Redis GEOSEARCH), and have a free slot.
 *
 * Score (lower is better) = road km from the rider to the shop + loadWeight × active orders.
 * With the default 1.5, a rider 1 km away with 2 orders (score 4) loses to a free rider 3 km
 * away (score 3): one more order costs as much as 1.5 extra km.
 */

/** Riders to try in auto mode before giving up for this attempt. */
const MAX_TRIES = 10;
export const TOP_SUGGESTIONS = 3;

/** Auto mode: the first try right after the order is made, then 5 retries 2 minutes apart. */
export const AUTO_ASSIGN_ATTEMPTS = 6;
export const AUTO_ASSIGN_RETRY_MS = 2 * 60_000;

const round = (n: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

async function findOrderOr404(businessId: string, orderId: string): Promise<OrderDocument> {
  const order = await OrderModel.findOne({ _id: orderId, businessId });
  if (!order) throw notFound('Order');
  return order;
}

interface LiveCandidate {
  riderId: string;
  name: string;
  lat: number;
  lng: number;
}

/** Nearby riders who are on duty with a recent ping, nearest first (straight line). */
async function liveRidersNear(
  businessId: string,
  shop: { lat: number; lng: number },
  radiusKm: number,
  now: number,
): Promise<LiveCandidate[]> {
  const near = await liveStore.findRidersNear(businessId, shop.lat, shop.lng, radiusKm);
  const ids = near.map((n) => n.riderId);
  const [lastPings, states] = await Promise.all([
    liveStore.lastActiveMany(businessId, ids),
    liveStore.readLiveMany(ids),
  ]);
  return ids.flatMap((riderId, i) => {
    const last = lastPings[i];
    const state = states[i];
    const fresh = last !== null && last !== undefined && now - last < STALE_AFTER_MS;
    if (!fresh || !state || state.businessId !== businessId || state.status === 'offline')
      return [];
    if (state.lat === undefined || state.lng === undefined) return [];
    return [{ riderId, name: state.name, lat: state.lat, lng: state.lng }];
  });
}

/**
 * Riders who could take an order of this shop now, best first.
 * Load (activeOrders / maxOrders) comes from MongoDB, where assignment changes it.
 */
export async function findCandidates(
  businessId: string,
  now = Date.now(),
): Promise<RiderSuggestion[]> {
  const business = await BusinessModel.findOne({ _id: businessId });
  if (!business) throw notFound('Business');
  const settings = settingsOf(business);
  const [shopLng, shopLat] = business.location.coordinates;
  const shop = { lat: shopLat ?? 0, lng: shopLng ?? 0 };

  const live = await liveRidersNear(businessId, shop, settings.assignRadiusKm, now);
  if (live.length === 0) return [];
  const riders = await RiderModel.find({
    _id: { $in: live.map((r) => r.riderId) },
    businessId,
    status: { $in: ['available', 'busy'] },
  });
  const load = new Map(riders.map((r) => [r.id as string, r]));
  const withSlot = live.filter((c) => {
    const r = load.get(c.riderId);
    return r !== undefined && r.activeOrders < r.maxOrders;
  });
  if (withSlot.length === 0) return [];

  // Road distance from each rider to the shop: point 0 is the shop, row i+1 is rider i.
  const matrix = await getMatrix([shop, ...withSlot]);
  return withSlot
    .map((c, i) => {
      const rider = load.get(c.riderId);
      const activeOrders = rider?.activeOrders ?? 0;
      const distanceKm = (matrix.distances[i + 1]?.[0] ?? 0) / 1000;
      return {
        riderId: c.riderId,
        name: c.name || 'Rider',
        distanceKm: round(distanceKm, 1),
        minutes: Math.round((matrix.durations[i + 1]?.[0] ?? 0) / 60),
        activeOrders,
        maxOrders: rider?.maxOrders ?? 0,
        score: round(distanceKm + settings.loadWeight * activeOrders, 2),
      };
    })
    .sort((a, b) => a.score - b.score || a.distanceKm - b.distanceKm);
}

/** GET /orders/:id/suggest-riders: the best 3 riders for a CREATED order. */
export async function suggestRiders(
  businessId: string,
  orderId: string,
): Promise<RiderSuggestion[]> {
  const order = await findOrderOr404(businessId, orderId);
  if (order.status !== 'CREATED')
    throw conflict('ORDER_NOT_WAITING', 'Only orders that are not assigned yet get suggestions.');
  return (await findCandidates(businessId)).slice(0, TOP_SUGGESTIONS);
}

// ---------- assigning ----------

export type AutoAssignResult =
  | { status: 'assigned'; order: OrderDocument; rider: RiderSuggestion }
  | { status: 'no-rider' }
  /** Someone else assigned (or cancelled) the order meanwhile. */
  | { status: 'not-waiting' };

/** A failed try that should move on to the next candidate (that rider just filled up). */
function isRiderFull(err: unknown): boolean {
  return err instanceof AppError && (err.code === 'RIDER_AT_CAPACITY' || err.code === 'NOT_FOUND');
}

/** The order is no longer CREATED: stop, it must not be assigned twice. */
function isOrderTaken(err: unknown): boolean {
  return (
    err instanceof InvalidTransitionError ||
    (err instanceof AppError && err.code === 'ORDER_CHANGED')
  );
}

/**
 * Tries the candidates best first. Each try is one atomic assignOrder (rider slot and order
 * status in one transaction), so when two orders race for a rider's last slot, one wins and
 * the other moves on to the next rider.
 */
export async function autoAssign(actor: Actor, orderId: string): Promise<AutoAssignResult> {
  const order = await findOrderOr404(actor.businessId, orderId);
  if (order.status !== 'CREATED') return { status: 'not-waiting' };
  const candidates = (await findCandidates(actor.businessId)).slice(0, MAX_TRIES);

  for (const rider of candidates) {
    try {
      const assigned = await assignOrder(
        actor,
        orderId,
        rider.riderId,
        `Auto-assigned: nearest rider (${rider.distanceKm} km, ${rider.activeOrders} active)`,
      );
      return { status: 'assigned', order: assigned, rider };
    } catch (err) {
      if (isOrderTaken(err)) return { status: 'not-waiting' };
      if (isRiderFull(err)) continue;
      throw err;
    }
  }
  return { status: 'no-rider' };
}

/** POST /orders/:id/auto-assign: assign to the best rider now, or 409 if there is none. */
export async function autoAssignNow(actor: Actor, orderId: string) {
  const result = await autoAssign(actor, orderId);
  if (result.status === 'assigned') return { order: result.order, rider: result.rider };
  if (result.status === 'not-waiting')
    throw conflict('ORDER_NOT_WAITING', 'This order is already assigned or closed.');
  throw conflict(
    'NO_RIDER_AVAILABLE',
    'No rider is free near the shop right now. Assign one by hand, or try again in a minute.',
  );
}

// ---------- auto mode (BullMQ job, see jobs/auto-assign.job.ts) ----------

export type AttemptResult = 'assigned' | 'not-waiting' | 'retry' | 'flagged';

async function flagNeedsManualAssign({ businessId, orderId }: AutoAssignJob): Promise<void> {
  const order = await OrderModel.findOneAndUpdate(
    { _id: orderId, businessId, status: 'CREATED' },
    { $set: { needsManualAssign: true } },
    { new: true },
  );
  if (order) emitOrderUpdate(businessId, { orderId, orderNo: order.orderNo, status: order.status });
}

/**
 * One try of auto mode. `attempt` counts from 1. After the last attempt finds no rider, the
 * order is flagged needsManualAssign for the dashboard.
 */
export async function runAutoAssignAttempt(
  job: AutoAssignJob,
  attempt: number,
): Promise<AttemptResult> {
  const result = await autoAssign({ businessId: job.businessId }, job.orderId);
  if (result.status !== 'no-rider') return result.status;
  if (attempt < AUTO_ASSIGN_ATTEMPTS) return 'retry';
  await flagNeedsManualAssign(job);
  logger.info(`[auto-assign] no rider for order ${job.orderId} after ${attempt} tries`);
  return 'flagged';
}
