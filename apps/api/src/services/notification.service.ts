import { LOGIN_OTP_TTL_MINUTES } from '@routekart/shared';
import { logger } from '../lib/logger';

/**
 * Customer notifications. A provider sends one text; today only ConsoleProvider exists (it
 * prints to the API log). An SMS or WhatsApp provider can replace it later without touching
 * the callers.
 *
 * Messages are sent from a BullMQ job (jobs/notifications.job.ts), with retries. The job is the
 * only place the plain OTP exists: it is never stored in MongoDB, returned by the API, or logged
 * by anything except ConsoleProvider, which stands in for the SMS itself.
 */
export interface NotificationProvider {
  readonly name: string;
  send(to: string, message: string): Promise<void>;
}

export class ConsoleProvider implements NotificationProvider {
  readonly name = 'console';

  async send(to: string, message: string): Promise<void> {
    logger.info(`[notify:console] SMS to ${maskPhone(to)}: ${message}`);
  }
}

/** "9876543210" → "******3210" */
export function maskPhone(phone: string): string {
  return phone.length <= 4 ? phone : `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}`;
}

let provider: NotificationProvider = new ConsoleProvider();

export function setNotificationProvider(next: NotificationProvider): void {
  provider = next;
}

// ---------- jobs ----------

export interface OutForDeliveryJob {
  kind: 'out-for-delivery';
  to: string;
  orderNo: string;
  businessName: string;
  trackUrl: string;
  otp: string;
}

export interface LoginOtpJob {
  kind: 'login-otp';
  to: string;
  businessName: string;
  otp: string;
}

export type NotificationJob = OutForDeliveryJob | LoginOtpJob;

/** Names a job in logs. Never includes the OTP. */
export const jobLabel = (job: NotificationJob): string =>
  job.kind === 'out-for-delivery'
    ? `${job.kind} SMS for ${job.orderNo}`
    : `${job.kind} SMS to ${maskPhone(job.to)}`;

export function buildOutForDeliveryMessage(job: OutForDeliveryJob): string {
  return (
    `Your order ${job.orderNo} from ${job.businessName} is on the way. ` +
    `Track: ${job.trackUrl}. Share OTP ${job.otp} only at delivery.`
  );
}

export function buildLoginOtpMessage(job: LoginOtpJob): string {
  return (
    `${job.otp} is your OTP to log in to ${job.businessName}. ` +
    `It works for ${LOGIN_OTP_TTL_MINUTES} minutes. Do not share it with anyone.`
  );
}

const buildMessage = (job: NotificationJob): string =>
  job.kind === 'login-otp' ? buildLoginOtpMessage(job) : buildOutForDeliveryMessage(job);

/** Runs one job (called by the BullMQ worker). Throws so BullMQ retries. */
export async function sendNotification(job: NotificationJob): Promise<void> {
  await provider.send(job.to, buildMessage(job));
}

// ---------- queue ----------

type Enqueue = (job: NotificationJob) => Promise<void>;
let enqueue: Enqueue | null = null;

/** Set by the notifications job when its queue starts. */
export function setNotificationQueue(next: Enqueue | null): void {
  enqueue = next;
}

/**
 * Queues a notification. A failure is logged (never with the OTP) and does not fail the order
 * update that caused it.
 */
export async function queueNotification(job: NotificationJob): Promise<void> {
  if (!enqueue) {
    logger.warn(`[notify] queue not running; ${jobLabel(job)} not sent`);
    return;
  }
  try {
    await enqueue(job);
  } catch (err) {
    logger.error({ err }, `[notify] could not queue ${jobLabel(job)}`);
  }
}
