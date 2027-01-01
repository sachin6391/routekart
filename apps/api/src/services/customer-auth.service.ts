import {
  CUSTOMER_SESSION_DAYS,
  LOGIN_OTP_MAX_ATTEMPTS,
  LOGIN_OTP_MAX_SENDS,
  LOGIN_OTP_RESEND_SECONDS,
  LOGIN_OTP_TTL_MINUTES,
  type VerifyLoginOtpInput,
  type LoginOtpSent,
} from '@routekart/shared';
import { randomBytes } from 'node:crypto';
import { AppError, badRequest, notFound, unauthorized } from '../lib/errors';
import { generateLoginOtp, hashOtp, verifyOtp } from '../lib/otp';
import { BusinessModel, CustomerModel, CustomerOtpModel, CustomerSessionModel } from '../models';
import type { BusinessDocument } from '../models/business.model';
import type { CustomerDocument } from '../models/customer.model';
import { notificationProvider, queueNotification } from './notification.service';
import { hashToken } from './token.service';

/**
 * Customer login for one shop: phone + OTP by SMS, then an opaque session token. Separate from
 * staff login on purpose: these tokens are not JWTs, so no staff or rider endpoint accepts them.
 */

const RESEND_MS = LOGIN_OTP_RESEND_SECONDS * 1000;
const SEND_WINDOW_MS = 60 * 60_000;

export interface CustomerContext {
  business: BusinessDocument;
  customer: CustomerDocument;
}

/** The slug in the address is what identifies the business, so this lookup is not scoped by it. */
export async function findShop(slug: string): Promise<BusinessDocument> {
  const business = await BusinessModel.findOne({ slug });
  if (!business) throw notFound('Shop');
  return business;
}

// ---------- OTP ----------

function tooSoon(seconds: number): AppError {
  return new AppError(429, 'OTP_TOO_SOON', `Wait ${seconds} s before asking for a new OTP.`, {
    retryAfterSeconds: seconds,
  });
}

/**
 * Saves a new OTP if this phone may get another SMS now. The update matches only the state that
 * was checked, so requests sent at the same moment cannot both pass.
 */
async function saveNewOtp(businessId: string, phone: string, otpHash: string, now: number) {
  const scope = { businessId, phone };
  const otp = {
    otpHash,
    attempts: 0,
    otpExpiresAt: new Date(now + LOGIN_OTP_TTL_MINUTES * 60_000),
    sentAt: new Date(now),
  };
  const firstOfWindow = { sends: 1, windowEndsAt: new Date(now + SEND_WINDOW_MS) };

  const last = await CustomerOtpModel.findOne(scope);
  if (!last) {
    await CustomerOtpModel.create({ ...scope, ...otp, ...firstOfWindow }).catch((err: unknown) => {
      if ((err as { code?: unknown }).code === 11000) throw tooSoon(LOGIN_OTP_RESEND_SECONDS);
      throw err;
    });
    return;
  }

  const waitMs = last.sentAt.getTime() + RESEND_MS - now;
  if (waitMs > 0) throw tooSoon(Math.ceil(waitMs / 1000));
  const sameWindow = last.windowEndsAt.getTime() > now;
  if (sameWindow && last.sends >= LOGIN_OTP_MAX_SENDS)
    throw new AppError(429, 'OTP_LIMIT', 'Too many OTPs for this number. Try again in an hour.');

  const window = sameWindow
    ? { sends: last.sends + 1, windowEndsAt: last.windowEndsAt }
    : firstOfWindow;
  const saved = await CustomerOtpModel.updateOne(
    { ...scope, sentAt: last.sentAt },
    { ...otp, ...window },
  );
  if (saved.modifiedCount === 0) throw tooSoon(LOGIN_OTP_RESEND_SECONDS);
}

/** Same answer whether or not the phone has ordered here, so it says nothing about who has. */
export async function requestLoginOtp(
  slug: string,
  phone: string,
  now = Date.now(),
): Promise<LoginOtpSent> {
  const business = await findShop(slug);
  const otp = generateLoginOtp();
  await saveNewOtp(business.id as string, phone, await hashOtp(otp), now);
  await queueNotification({ kind: 'login-otp', to: phone, businessName: business.name, otp });
  return {
    resendAfterSeconds: LOGIN_OTP_RESEND_SECONDS,
    channel: notificationProvider().channel,
  };
}

/** Counts the attempt before comparing, so parallel guesses cannot get extra tries. */
async function useOtp(businessId: string, { phone, otp }: VerifyLoginOtpInput, now: number) {
  const scope = { businessId, phone };
  const state = await CustomerOtpModel.findOneAndUpdate(
    {
      ...scope,
      otpHash: { $exists: true },
      otpExpiresAt: { $gt: new Date(now) },
      attempts: { $lt: LOGIN_OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (!state?.otpHash)
    throw badRequest('OTP_EXPIRED', 'This OTP does not work any more. Ask for a new one.');
  if (!(await verifyOtp(otp, state.otpHash))) {
    const left = LOGIN_OTP_MAX_ATTEMPTS - state.attempts;
    throw new AppError(
      400,
      'WRONG_OTP',
      left > 0
        ? `Wrong OTP. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`
        : 'Wrong OTP. Ask for a new one.',
      { attemptsLeft: left },
    );
  }
  // Each OTP logs in once.
  const used = await CustomerOtpModel.updateOne(
    { ...scope, otpHash: state.otpHash },
    { $unset: { otpHash: '' } },
  );
  if (used.modifiedCount === 0) throw badRequest('OTP_EXPIRED', 'This OTP was already used.');
}

// ---------- session ----------

async function startSession(customer: CustomerDocument, now: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await CustomerSessionModel.create({
    businessId: customer.businessId,
    customerId: customer._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(now + CUSTOMER_SESSION_DAYS * 24 * 60 * 60_000),
  });
  return token;
}

export async function verifyLoginOtp(
  slug: string,
  input: VerifyLoginOtpInput,
  now = Date.now(),
): Promise<{ token: string; customer: CustomerDocument }> {
  const business = await findShop(slug);
  await useOtp(business.id as string, input, now);
  const who = { businessId: business._id, phone: input.phone };
  const customer = await CustomerModel.findOneAndUpdate(
    who,
    { $setOnInsert: who },
    { upsert: true, new: true },
  );
  return { token: await startSession(customer, now), customer };
}

/** The customer behind a session token, only for the shop in the address. */
export async function authenticateCustomer(slug: string, token: string): Promise<CustomerContext> {
  const business = await findShop(slug);
  const session = await CustomerSessionModel.findOne({
    businessId: business._id,
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  const customer =
    session && (await CustomerModel.findOne({ _id: session.customerId, businessId: business._id }));
  if (!customer) throw unauthorized('Please log in again');
  return { business, customer };
}

export async function logoutCustomer(slug: string, token: string): Promise<void> {
  const business = await findShop(slug);
  await CustomerSessionModel.deleteOne({
    businessId: business._id,
    tokenHash: hashToken(token),
  });
}
