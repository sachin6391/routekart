import {
  assertTransition,
  type ChangeOrderStatusInput,
  type CreateOrderInput,
  type ListOrdersQuery,
  type OrderStatus,
} from '@routekart/shared';
import type { ClientSession, FilterQuery } from 'mongoose';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { istDayRange, istToday } from '../lib/time';
import { runInTransaction } from '../lib/transaction';
import type { AuthContext } from '../middlewares/authenticate';
import { CounterModel, OrderModel, RiderModel } from '../models';
import type { Order, OrderDocument } from '../models/order.model';
import { findRiderForUser } from './rider.service';

const ORDER_NO_PREFIX = 'RK-';
const ORDER_NO_START = 1000;

/** Statuses in which an order is with a rider and counts toward rider.activeOrders. */
const WITH_RIDER: readonly OrderStatus[] = ['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

/** What a rider may set through POST /orders/:id/status. */
const RIDER_TARGETS: readonly OrderStatus[] = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED'];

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

function historyEntry(by: string, from: OrderStatus | undefined, to: OrderStatus, note?: string) {
  return { from, to, by, at: new Date(), note };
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

const changedMeanwhile = () =>
  conflict('ORDER_CHANGED', 'The order was changed by someone else. Reload it and try again.');

// ---------- create / read ----------

export async function createOrder(auth: AuthContext, input: CreateOrderInput): Promise<OrderDocument> {
  return runInTransaction(async (session) => {
    const orderNo = await nextOrderNo(auth.businessId, session);
    const [order] = await OrderModel.create(
      [
        {
          ...input,
          businessId: auth.businessId,
          orderNo,
          amount: computeAmount(input.items),
          status: 'CREATED',
          statusHistory: [historyEntry(auth.userId, undefined, 'CREATED')],
        },
      ],
      { session },
    );
    if (!order) throw new Error('Order was not created');
    return order;
  });
}

export async function listOrders(businessId: string, query: ListOrdersQuery): Promise<OrderPage> {
  const filter: FilterQuery<Order> = { businessId };
  if (query.status) filter.status = query.status;
  if (query.riderId) filter.riderId = query.riderId;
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

async function reserveRiderSlot(businessId: string, riderId: string, session: ClientSession): Promise<void> {
  const rider = await RiderModel.findOneAndUpdate(
    { _id: riderId, businessId, $expr: { $lt: ['$activeOrders', '$maxOrders'] } },
    { $inc: { activeOrders: 1 } },
    { new: true, session },
  );
  if (rider) return;
  const exists = await RiderModel.exists({ _id: riderId, businessId }).session(session);
  if (!exists) throw notFound('Rider');
  throw conflict('RIDER_AT_CAPACITY', 'This rider already has the maximum number of active orders.');
}

async function releaseRiderSlot(businessId: string, riderId: unknown, session: ClientSession): Promise<void> {
  await RiderModel.updateOne(
    { _id: riderId, businessId, activeOrders: { $gt: 0 } },
    { $inc: { activeOrders: -1 } },
    { session },
  );
}

export async function assignOrder(
  auth: AuthContext,
  orderId: string,
  riderId: string,
): Promise<OrderDocument> {
  return runInTransaction(async (session) => {
    const order = await findOrderOr404(auth.businessId, orderId, session);
    assertTransition(order.status, 'ASSIGNED');
    await reserveRiderSlot(auth.businessId, riderId, session);

    const updated = await OrderModel.findOneAndUpdate(
      { _id: order._id, businessId: auth.businessId, status: order.status },
      {
        $set: { status: 'ASSIGNED', riderId },
        $push: { statusHistory: historyEntry(auth.userId, order.status, 'ASSIGNED') },
      },
      { new: true, session },
    );
    if (!updated) throw changedMeanwhile();
    return updated;
  });
}

// ---------- status change ----------

async function checkRiderMayChange(auth: AuthContext, order: OrderDocument, to: OrderStatus): Promise<void> {
  const me = await findRiderForUser(auth.businessId, auth.userId);
  if (!order.riderId?.equals(me._id)) throw forbidden('You can only update orders assigned to you');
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

  return runInTransaction(async (session) => {
    const order = await findOrderOr404(auth.businessId, orderId, session);
    if (auth.role === 'rider') await checkRiderMayChange(auth, order, to);
    assertTransition(order.status, to);

    const update: Record<string, unknown> = {
      $set: { status: to },
      $push: { statusHistory: historyEntry(auth.userId, order.status, to, note) },
    };
    if (to === 'CREATED') update.$unset = { riderId: 1 }; // unassign

    const updated = await OrderModel.findOneAndUpdate(
      { _id: order._id, businessId: auth.businessId, status: order.status },
      update,
      { new: true, session },
    );
    if (!updated) throw changedMeanwhile();

    const leavesRider = WITH_RIDER.includes(order.status) && !WITH_RIDER.includes(to);
    if (order.riderId && leavesRider) await releaseRiderSlot(auth.businessId, order.riderId, session);
    return updated;
  });
}
