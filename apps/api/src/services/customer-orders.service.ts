import {
  MAX_WAITING_ORDERS,
  phoneVariants,
  type CustomerOrder,
  type CustomerOrderPage,
  type CustomerOrdersQuery,
  type CustomerProfile,
  type PlaceOrderInput,
  type PublicShop,
} from '@routekart/shared';
import { AppError, conflict } from '../lib/errors';
import { emitOrderUpdate } from '../lib/realtime';
import { OrderModel } from '../models';
import type { BusinessDocument } from '../models/business.model';
import type { OrderDocument } from '../models/order.model';
import type { CustomerContext } from './customer-auth.service';
import { computeAmount, insertOrder } from './order.service';
import { findAvailable } from './product.service';

export const toPublicShop = (business: BusinessDocument): PublicShop => ({
  name: business.name,
  slug: business.slug,
  phone: business.phone,
  address: business.address,
});

/** Only what the customer may see; new order fields stay private unless added here. */
function toCustomerOrder(order: OrderDocument): CustomerOrder {
  return {
    id: order.id as string,
    orderNo: order.orderNo,
    status: order.status,
    items: order.items.map(({ name, qty, price }) => ({ name, qty, price })),
    amount: order.amount,
    paymentMode: order.paymentMode,
    address: order.customer?.address ?? '',
    createdAt: order.createdAt.toISOString(),
    trackingToken: order.trackingToken ?? null,
  };
}

/** Orders this shop saved with the customer's phone number, which the OTP proved is theirs. */
const ownOrders = ({ business, customer }: CustomerContext) => ({
  businessId: business._id,
  'customer.phone': { $in: phoneVariants(customer.phone) },
});

export async function listCustomerOrders(
  ctx: CustomerContext,
  { page, limit }: CustomerOrdersQuery,
): Promise<CustomerOrderPage> {
  const filter = ownOrders(ctx);
  const [orders, total] = await Promise.all([
    OrderModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    OrderModel.countDocuments(filter),
  ]);
  return { items: orders.map(toCustomerOrder), page, limit, total };
}

export async function getCustomerProfile(ctx: CustomerContext): Promise<CustomerProfile> {
  const latest = await OrderModel.findOne(ownOrders(ctx)).sort({ createdAt: -1 });
  return {
    phone: ctx.customer.phone,
    name: latest?.customer?.name ?? null,
    address: latest?.customer?.address ?? null,
  };
}

// ---------- placing an order ----------

/** The shop's own names and prices for the cart; the customer sends only ids and quantities. */
async function priceCart(businessId: string, input: PlaceOrderInput) {
  const products = await findAvailable(
    businessId,
    input.items.map((i) => i.productId),
  );
  const items = input.items.flatMap(({ productId, qty }) => {
    const product = products.find((p) => p.id === productId);
    return product ? [{ name: product.name, qty, price: product.price }] : [];
  });
  if (items.length < input.items.length)
    throw conflict(
      'ITEM_UNAVAILABLE',
      'Some items are not available any more. Check your cart and order again.',
    );
  if (computeAmount(items) !== input.expectedAmount)
    throw conflict('PRICE_CHANGED', 'Prices have changed. Check the new total and order again.');
  return items;
}

/** Keeps one person from flooding the shop with orders nobody has looked at yet. */
async function checkWaitingOrders(ctx: CustomerContext): Promise<void> {
  const waiting = await OrderModel.countDocuments({
    ...ownOrders(ctx),
    source: 'customer',
    status: 'CREATED',
  });
  if (waiting >= MAX_WAITING_ORDERS)
    throw new AppError(
      429,
      'TOO_MANY_WAITING',
      `You already have ${waiting} orders waiting for the shop. Call the shop if it is urgent.`,
    );
}

/**
 * An order placed by the customer: cash on delivery, with their verified phone number. It always
 * waits for the shop, also in auto-assign mode: staff assign a rider (accepting it) or cancel it.
 */
export async function placeCustomerOrder(
  ctx: CustomerContext,
  input: PlaceOrderInput,
): Promise<CustomerOrder> {
  const businessId = ctx.business.id as string;
  const { requestId } = input;
  const findPlaced = () => OrderModel.findOne({ ...ownOrders(ctx), requestId });

  const earlier = await findPlaced();
  if (earlier) return toCustomerOrder(earlier);
  await checkWaitingOrders(ctx);
  const items = await priceCart(businessId, input);

  let order: OrderDocument;
  try {
    order = await insertOrder(
      businessId,
      {
        customer: {
          name: input.name,
          phone: ctx.customer.phone,
          address: input.address,
          location: input.location,
        },
        items,
        paymentMode: 'COD',
        source: 'customer',
        requestId,
      },
      {
        from: undefined,
        to: 'CREATED',
        by: undefined,
        auto: undefined,
        at: new Date(),
        note: undefined,
      },
    );
  } catch (err) {
    // The same request arrived twice at once and the other one won.
    const placed = (err as { code?: unknown }).code === 11000 ? await findPlaced() : null;
    if (!placed) throw err;
    return toCustomerOrder(placed);
  }
  emitOrderUpdate(businessId, {
    orderId: order.id as string,
    orderNo: order.orderNo,
    status: order.status,
    placedByCustomer: true,
  });
  return toCustomerOrder(order);
}
