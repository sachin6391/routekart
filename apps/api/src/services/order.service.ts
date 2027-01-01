import {
  assertTransition,
  type ChangeOrderStatusInput,
  type CreateOrderInput,
  type ListOrdersQuery,
  type OrderStatus,
} from '@routekart/shared';
import type { ClientSession, FilterQuery } from 'mongoose';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { generateOtp, generateTrackingToken, hashOtp } from '../lib/otp';
import { istDayRange, istToday } from '../lib/time';
import { runInTransaction } from '../lib/transaction';
import type { AuthContext } from '../middlewares/authenticate';
import { CounterModel, OrderModel, RiderModel } from '../models';
import type { Order, OrderDocument } from '../models/order.model';
import { queueAutoAssign } from './auto-assign-queue';
import { afterStatusChange } from './order-effects.service';
import { findRiderForUser } from './rider.service';
import { getSettings } from './settings.service';

const ORDER_NO_PREFIX = 'RK-';
const ORDER_NO_START = 1000;

/** Statuses in which an order is with a rider and counts toward rider.activeOrders. */
const WITH_RIDER: readonly OrderStatus[] = ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

/**
 * What a rider may set through POST /orders/:id/status. DELIVERED is not here: riders deliver
 * through POST /orders/:id/deliver, which needs proof (delivery.service.ts).
 */
const RIDER_TARGETS: readonly OrderStatus[] = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'FAILED'];

export interface OrderPage {
  items: OrderDocument[];
  page: number;
  limit: number;
  total: number;
}

// ---------- helpers ----------

export function computeAmount(items: CreateOrderInput['items']): number {
  return items.reduce((sum, item) => sum + item.qty * item.price, 0);
}

export function formatOrderNo(seq: number): string {
  return `${ORDER_NO_PREFIX}${ORDER_NO_START + seq}`;
}

async function nextOrderNo(businessId: string, session: ClientSession): Promise<string> {
  const counter = await CounterModel.findOneAndUpdate(
    { businessId, key: 'order' },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session },
  );
  return formatOrderNo(counter.seq);
}

/**
 * Who changes an order: a logged-in user, or RouteKart itself (the auto-assign job), which has
 * no userId. AuthContext fits this shape.
 */
export interface Actor {
  businessId: string;
  userId?: string;
}

export function historyEntry(
  by: string | undefined,
  from: OrderStatus | undefined,
  to: OrderStatus,
  note?: string,
) {
  return { from, to, by, auto: by ? undefined : true, at: new Date(), note };
}

async function findOrderOr404(
  businessId: string,
  orderId: string,
  session?: ClientSession,
): Promise<OrderDocument> {
  const order = await OrderModel.findOne({ _id: orderId, businessId }).session(session ?? null);
  if (!order) throw notFound('Order');
  return order;
}

export const changedMeanwhile = () =>
  conflict('ORDER_CHANGED', 'The order was changed by someone else. Reload it and try again.');

// ---------- create / read ----------

/**
 * Every order gets a tracking link and an OTP hash. The plain OTP is thrown away here: a new
 * one is made when the order goes out for delivery, and only that one is sent to the customer.
 */
export async function insertOrder(
  businessId: string,
  fields: CreateOrderInput & { source?: 'customer'; requestId?: string },
  created: ReturnType<typeof historyEntry>,
): Promise<OrderDocument> {
  const otpHash = await hashOtp(generateOtp());
  return runInTransaction(async (session) => {
    const orderNo = await nextOrderNo(businessId, session);
    const [order] = await OrderModel.create(
      [
        {
          ...fields,
          businessId,
          orderNo,
          amount: computeAmount(fields.items),
          status: 'CREATED',
          statusHistory: [created],
          trackingToken: generateTrackingToken(),
          otpHash,
        },
      ],
      { session },
    );
    if (!order) throw new Error('Order was not created');
    return order;
  });
}

/** An order made by staff. In auto mode it goes to a rider by itself. */
export async function createOrder(
  auth: AuthContext,
  input: CreateOrderInput,
): Promise<OrderDocument> {
  const order = await insertOrder(
    auth.businessId,
    input,
    historyEntry(auth.userId, undefined, 'CREATED'),
  );
  const settings = await getSettings(auth.businessId);
  if (settings.autoAssign === 'auto')
    await queueAutoAssign({ businessId: auth.businessId, orderId: order.id as string });
  return order;
}

export async function listOrders(businessId: string, query: ListOrdersQuery): Promise<OrderPage> {
  const filter: FilterQuery<Order> = { businessId };
  if (query.status) filter.status = query.status;
  if (query.riderId) filter.riderId = query.riderId;
  if (query.flagged) filter['flags.farDelivery'] = true;
  if (query.needsManualAssign) filter.needsManualAssign = true;
  if (query.date) {
    const { start, end } = istDayRange(query.date);
    filter.createdAt = { $gte: start, $lt: end };
  }

  const [items, total] = await Promise.all([
    OrderModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    OrderModel.countDocuments(filter),
  ]);
  return { items, page: query.page, limit: query.limit, total };
}

/** Owners and dispatchers see any order of their business; riders only their own. */
export async function getOrder(auth: AuthContext, orderId: string): Promise<OrderDocument> {
  const order = await findOrderOr404(auth.businessId, orderId);
  if (auth.role === 'rider') {
    const me = await findRiderForUser(auth.businessId, auth.userId);
    if (!order.riderId?.equals(me._id)) throw notFound('Order');
  }
  return order;
}

/** A rider's orders: everything still with them, plus what they finished today (IST). */
export async function listMyOrders(auth: AuthContext): Promise<OrderDocument[]> {
  const me = await findRiderForUser(auth.businessId, auth.userId);
  const { start } = istDayRange(istToday());
  return OrderModel.find({
    businessId: auth.businessId,
    riderId: me._id,
    $or: [{ status: { $in: WITH_RIDER } }, { updatedAt: { $gte: start } }],
  }).sort({ createdAt: 1 });
}

// ---------- assign ----------

async function reserveRiderSlot(
  businessId: string,
  riderId: string,
  session: ClientSession,
): Promise<void> {
  const rider = await RiderModel.findOneAndUpdate(
    { _id: riderId, businessId, $expr: { $lt: ['$activeOrders', '$maxOrders'] } },
    { $inc: { activeOrders: 1 } },
    { new: true, session },
  );
  if (rider) return;
  const exists = await RiderModel.exists({ _id: riderId, businessId }).session(session);
  if (!exists) throw notFound('Rider');
  throw conflict(
    'RIDER_AT_CAPACITY',
    'This rider already has the maximum number of active orders.',
  );
}

export async function releaseRiderSlot(
  businessId: string,
  riderId: unknown,
  session: ClientSession,
): Promise<void> {
  await RiderModel.updateOne(
    { _id: riderId, businessId, activeOrders: { $gt: 0 } },
    { $inc: { activeOrders: -1 } },
    { session },
  );
}

/**
 * Gives a CREATED order to a rider, atomically, in one transaction: the rider's slot is taken
 * only while activeOrders < maxOrders, and the order changes only while it is still CREATED.
 * If either fails, nothing is saved, so an order is never assigned twice and a rider never gets
 * more orders than maxOrders, even when two assignments race.
 */
export async function assignOrder(
  actor: Actor,
  orderId: string,
  riderId: string,
  note?: string,
): Promise<OrderDocument> {
  const updated = await runInTransaction(async (session) => {
    const order = await findOrderOr404(actor.businessId, orderId, session);
    assertTransition(order.status, 'ASSIGNED');
    await reserveRiderSlot(actor.businessId, riderId, session);

    const updated = await OrderModel.findOneAndUpdate(
      { _id: order._id, businessId: actor.businessId, status: 'CREATED' },
      {
        $set: { status: 'ASSIGNED', riderId },
        $unset: { needsManualAssign: 1 },
        $push: { statusHistory: historyEntry(actor.userId, order.status, 'ASSIGNED', note) },
      },
      { new: true, session },
    );
    if (!updated) throw changedMeanwhile();
    return updated;
  });
  await afterStatusChange(updated, 'CREATED');
  return updated;
}

// ---------- status change ----------

async function checkRiderMayChange(
  auth: AuthContext,
  order: OrderDocument,
  to: OrderStatus,
): Promise<void> {
  const me = await findRiderForUser(auth.businessId, auth.userId);
  if (!order.riderId?.equals(me._id)) throw forbidden('You can only update orders assigned to you');
  if (to === 'DELIVERED')
    throw forbidden('Deliver with the OTP or a photo: use the Deliver button in the app');
  if (!RIDER_TARGETS.includes(to)) throw forbidden(`Riders cannot set an order to ${to}`);
}

export async function changeOrderStatus(
  auth: AuthContext,
  orderId: string,
  input: ChangeOrderStatusInput,
): Promise<OrderDocument> {
  const { to, note } = input;
  if (to === 'ASSIGNED') {
    throw badRequest('USE_ASSIGN_ENDPOINT', 'To assign an order use POST /orders/:id/assign');
  }

  // A fresh OTP for the customer SMS; only its hash is saved.
  const otp = to === 'OUT_FOR_DELIVERY' ? generateOtp() : undefined;
  const otpHash = otp ? await hashOtp(otp) : undefined;

  let previousRider: string | undefined;
  const { updated, from } = await runInTransaction(async (session) => {
    const order = await findOrderOr404(auth.businessId, orderId, session);
    previousRider = order.riderId?.toString();
    if (auth.role === 'rider') await checkRiderMayChange(auth, order, to);
    assertTransition(order.status, to);

    const update: Record<string, unknown> = {
      $set: otpHash ? { status: to, otpHash, otpAttempts: 0 } : { status: to },
      $push: { statusHistory: historyEntry(auth.userId, order.status, to, note) },
    };
    if (to === 'CREATED') update.$unset = { riderId: 1 }; // unassign
    if (otpHash) update.$unset = { otpLockedUntil: 1 };

    const updated = await OrderModel.findOneAndUpdate(
      { _id: order._id, businessId: auth.businessId, status: order.status },
      update,
      { new: true, session },
    );
    if (!updated) throw changedMeanwhile();

    const leavesRider = WITH_RIDER.includes(order.status) && !WITH_RIDER.includes(to);
    if (order.riderId && leavesRider)
      await releaseRiderSlot(auth.businessId, order.riderId, session);
    return { updated, from: order.status };
  });
  await afterStatusChange(updated, from, { otp, previousRiderId: previousRider });
  return updated;
}
