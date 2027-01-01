import {
  assertTransition,
  OTP_LOCK_MINUTES,
  OTP_MAX_ATTEMPTS,
  type BusinessSettings,
  type DeliverOrderInput,
} from '@routekart/shared';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors';
import { distanceMeters } from '../lib/geo';
import { verifyOtp } from '../lib/otp';
import { runInTransaction } from '../lib/transaction';
import type { AuthContext } from '../middlewares/authenticate';
import { OrderModel } from '../models';
import type { OrderDocument } from '../models/order.model';
import { afterStatusChange } from './order-effects.service';
import { changedMeanwhile, historyEntry, releaseRiderSlot } from './order.service';
import { findRiderForUser } from './rider.service';
import { getSettings } from './settings.service';
import { assertOwnProofPhoto } from './upload.service';

/**
 * Proof of delivery: POST /orders/:id/deliver. The rider proves the delivery with the
 * customer's OTP, or (if the shop allows it) a photo and a note. The rider's location is saved
 * with the proof, and a delivery far from the customer's pin is flagged but still allowed.
 */

export interface DeliverResult {
  order: OrderDocument;
  farDelivery: boolean;
  distanceMeters: number | null;
}

const LOCK_MS = OTP_LOCK_MINUTES * 60_000;

// ---------- checks ----------

async function findOwnOrder(auth: AuthContext, orderId: string) {
  const rider = await findRiderForUser(auth.businessId, auth.userId);
  const order = await OrderModel.findOne({ _id: orderId, businessId: auth.businessId }).select(
    '+otpHash',
  );
  if (!order) throw notFound('Order');
  if (!order.riderId?.equals(rider._id))
    throw forbidden('You can only deliver orders assigned to you');
  return { rider, order };
}

function checkCod(order: OrderDocument, input: DeliverOrderInput): void {
  if (order.paymentMode !== 'COD' || input.codCollected === true) return;
  const rupees = (order.amount / 100).toLocaleString('en-IN');
  throw badRequest(
    'COD_NOT_COLLECTED',
    `Collect Rs ${rupees} in cash and tick "Cash collected" first.`,
  );
}

function otpLocked(until: Date): AppError {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  return new AppError(
    423,
    'OTP_LOCKED',
    `Too many wrong OTPs. Try again in ${minutes} min, or call the shop.`,
    { lockedUntil: until.toISOString() },
  );
}

/** After the lock time is over, the rider gets 5 new attempts. */
async function clearExpiredLock(order: OrderDocument, now: Date): Promise<void> {
  await OrderModel.updateOne(
    { _id: order._id, businessId: order.businessId, otpLockedUntil: { $lte: now } },
    { $set: { otpAttempts: 0 }, $unset: { otpLockedUntil: 1 } },
  );
}

/** Locks the OTP (if not already locked) and returns when the lock ends. */
async function lockOtp(order: OrderDocument, now: Date): Promise<Date> {
  const until = new Date(now.getTime() + LOCK_MS);
  const locked = await OrderModel.findOneAndUpdate(
    {
      _id: order._id,
      businessId: order.businessId,
      $or: [{ otpLockedUntil: { $exists: false } }, { otpLockedUntil: null }],
    },
    { $set: { otpLockedUntil: until } },
    { new: true },
  );
  if (locked?.otpLockedUntil) return locked.otpLockedUntil;
  const current = await OrderModel.findOne({ _id: order._id, businessId: order.businessId });
  return current?.otpLockedUntil ?? until;
}

/**
 * Checks the OTP. The attempt is counted before the hash is compared, in one atomic update that
 * only matches while fewer than 5 attempts were used and there is no lock: however many requests
 * arrive at once, at most 5 OTPs are ever compared before the lock.
 */
async function checkOtp(order: OrderDocument, otp: string, now: Date): Promise<void> {
  if (!order.otpHash)
    throw badRequest('NO_OTP', 'This order has no OTP. Use "Customer has no OTP?" instead.');
  if (order.otpLockedUntil && order.otpLockedUntil > now) throw otpLocked(order.otpLockedUntil);
  if (order.otpLockedUntil) await clearExpiredLock(order, now);

  const counted = await OrderModel.findOneAndUpdate(
    {
      _id: order._id,
      businessId: order.businessId,
      otpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      $or: [{ otpLockedUntil: { $exists: false } }, { otpLockedUntil: null }],
    },
    { $inc: { otpAttempts: 1 } },
    { new: true },
  );
  if (!counted) throw otpLocked(await lockOtp(order, now));

  if (await verifyOtp(otp, order.otpHash)) return;

  const left = OTP_MAX_ATTEMPTS - counted.otpAttempts;
  if (left <= 0) throw otpLocked(await lockOtp(order, now));
  throw new AppError(
    400,
    'WRONG_OTP',
    `Wrong OTP. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`,
    { attemptsLeft: left },
  );
}

async function checkProof(
  order: OrderDocument,
  input: DeliverOrderInput,
  settings: BusinessSettings,
  now: Date,
): Promise<void> {
  if (input.method === 'otp') return checkOtp(order, input.otp, now);
  if (!settings.allowPhotoProof)
    throw forbidden('This shop does not allow photo proof. Ask the customer for the OTP.');
  assertOwnProofPhoto(input.photoUrl, order.businessId.toString());
}

// ---------- distance ----------

/** Metres from the rider to the customer's pin, rounded; null if the order has no pin. */
function distanceToCustomer(order: OrderDocument, input: DeliverOrderInput): number | null {
  const [lng, lat] = order.customer?.location?.coordinates ?? [];
  if (lat === undefined || lng === undefined) return null;
  return Math.round(distanceMeters({ lat: input.lat, lng: input.lng }, { lat, lng }));
}

// ---------- deliver ----------

function proofOf(input: DeliverOrderInput, distance: number | null, now: Date) {
  return {
    method: input.method,
    photoUrl: input.method === 'photo' ? input.photoUrl : undefined,
    note: input.method === 'photo' ? input.note : undefined,
    riderLocation: { type: 'Point', coordinates: [input.lng, input.lat] },
    distanceMeters: distance ?? undefined,
    codCollected: input.codCollected,
    verifiedAt: now,
  };
}

async function saveDelivery(
  auth: AuthContext,
  order: OrderDocument,
  input: DeliverOrderInput,
  distance: number | null,
  far: boolean,
  now: Date,
): Promise<OrderDocument> {
  return runInTransaction(async (session) => {
    const updated = await OrderModel.findOneAndUpdate(
      {
        _id: order._id,
        businessId: auth.businessId,
        riderId: order.riderId,
        status: 'OUT_FOR_DELIVERY',
      },
      {
        $set: {
          status: 'DELIVERED',
          proof: proofOf(input, distance, now),
          'flags.farDelivery': far,
          otpAttempts: 0,
        },
        // The OTP is used up.
        $unset: { otpHash: 1, otpLockedUntil: 1 },
        $push: {
          statusHistory: historyEntry(
            auth.userId,
            'OUT_FOR_DELIVERY',
            'DELIVERED',
            input.method === 'photo' ? input.note : undefined,
          ),
        },
      },
      { new: true, session },
    );
    if (!updated) throw changedMeanwhile();
    await releaseRiderSlot(auth.businessId, order.riderId, session);
    return updated;
  });
}

export async function deliverOrder(
  auth: AuthContext,
  orderId: string,
  input: DeliverOrderInput,
  now = new Date(),
): Promise<DeliverResult> {
  const { order } = await findOwnOrder(auth, orderId);
  assertTransition(order.status, 'DELIVERED');
  checkCod(order, input);
  const settings = await getSettings(auth.businessId);
  await checkProof(order, input, settings, now);

  const distance = distanceToCustomer(order, input);
  const far = distance !== null && distance > settings.deliveryRadiusMeters;
  const updated = await saveDelivery(auth, order, input, distance, far, now);
  await afterStatusChange(updated, 'OUT_FOR_DELIVERY', {
    previousRiderId: order.riderId?.toString(),
  });
  return { order: updated, farDelivery: far, distanceMeters: distance };
}
