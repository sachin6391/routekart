import { z } from 'zod';
import type { OrderItem, OrderStatus, PaymentMode } from './types';

/**
 * The customer side of a shop: /shop/<slug>. Customers log in with their phone number and an
 * OTP sent by WhatsApp or SMS, and see only their own orders at that shop. They are not Users: a customer
 * session never works on staff or rider endpoints.
 */

export const shopSlugSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** An Indian mobile number in any usual form ("+91 98765 43210", "09876543210"), as 10 digits. */
export const customerPhoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^(?:\+?91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number'));

/** The ways shops may have saved the same number on an order. */
export const phoneVariants = (phone: string): string[] => [
  phone,
  `+91${phone}`,
  `91${phone}`,
  `0${phone}`,
];

export const LOGIN_OTP_LENGTH = 6;
export const LOGIN_OTP_TTL_MINUTES = 5;
export const LOGIN_OTP_MAX_ATTEMPTS = 5;
export const LOGIN_OTP_RESEND_SECONDS = 30;
/** SMS per phone and shop in one hour. */
export const LOGIN_OTP_MAX_SENDS = 5;
export const CUSTOMER_SESSION_DAYS = 30;

/** Where the customer gets the OTP. */
export type OtpChannel = 'sms' | 'whatsapp';
export interface LoginOtpSent {
  resendAfterSeconds: number;
  channel: OtpChannel;
}

export const requestLoginOtpSchema = z.object({ phone: customerPhoneSchema });
export type RequestLoginOtpInput = z.infer<typeof requestLoginOtpSchema>;

export const verifyLoginOtpSchema = z.object({
  phone: customerPhoneSchema,
  otp: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${LOGIN_OTP_LENGTH}}$`), `The OTP has ${LOGIN_OTP_LENGTH} digits`),
});
export type VerifyLoginOtpInput = z.infer<typeof verifyLoginOtpSchema>;

export const customerOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CustomerOrdersQuery = z.infer<typeof customerOrdersQuerySchema>;

/** What anyone may see about a shop. */
export interface PublicShop {
  name: string;
  slug: string;
  phone: string;
  address: string;
}

export interface CustomerProfile {
  phone: string;
  /** From their latest order; null for someone who never ordered here. */
  name: string | null;
  /** From their latest order, to fill in the next one. */
  address: string | null;
}

/** An order as its customer sees it: no rider, staff, proof or OTP details. */
export interface CustomerOrder {
  id: string;
  orderNo: string;
  status: OrderStatus;
  items: OrderItem[];
  /** Paise. */
  amount: number;
  paymentMode: PaymentMode;
  address: string;
  createdAt: string;
  /** For /track/<token>. Null on old orders. */
  trackingToken: string | null;
}

export interface CustomerOrderPage {
  items: CustomerOrder[];
  page: number;
  limit: number;
  total: number;
}
