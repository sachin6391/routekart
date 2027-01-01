import { LOGIN_OTP_TTL_MINUTES, type OtpChannel } from '@routekart/shared';
import { env, type Env } from '../config/env';
import { logger } from '../lib/logger';
import { WhatsAppProvider } from './whatsapp.provider';

/**
 * Customer notifications. WhatsAppProvider sends them when its keys are in .env; without them
 * ConsoleProvider prints the text to the API log.
 *
 * Messages are sent from a BullMQ job (jobs/notifications.job.ts), with retries. The job is the
 * only place the plain OTP exists: it is never stored in MongoDB, returned by the API, or logged
 * by anything except ConsoleProvider, which stands in for the SMS itself.
 */
export interface NotificationProvider {
  readonly name: string;
  /** Where customers should look for the message. */
  readonly channel: OtpChannel;
  /** Throws to try again later, or PermanentNotificationError when that cannot help. */
  send(job: NotificationJob): Promise<void>;
}

export class ConsoleProvider implements NotificationProvider {
  readonly name = 'console';
  readonly channel = 'sms' as const;

  async send(job: NotificationJob): Promise<void> {
    logger.info(`[notify:console] SMS to ${maskPhone(job.to)}: ${buildMessage(job)}`);
  }
}

/** "9876543210" → "******3210" */
export function maskPhone(phone: string): string {
  return phone.length <= 4 ? phone : `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}`;
}

/** WhatsApp when its keys are set, else the log. */
export function createProvider(config: Env = env): NotificationProvider {
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneNumberId } = config;
  if (!token || !phoneNumberId) return new ConsoleProvider();
  return new WhatsAppProvider({
    token,
    phoneNumberId,
    apiVersion: config.WHATSAPP_API_VERSION,
    language: config.WHATSAPP_TEMPLATE_LANGUAGE,
    loginTemplate: config.WHATSAPP_LOGIN_TEMPLATE,
    deliveryOtpTemplate: config.WHATSAPP_DELIVERY_OTP_TEMPLATE,
    onTheWayTemplate: config.WHATSAPP_ON_THE_WAY_TEMPLATE,
  });
}

let provider: NotificationProvider = createProvider();

export const notificationProvider = (): NotificationProvider => provider;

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
    ? `${job.kind} message for ${job.orderNo}`
    : `${job.kind} message to ${maskPhone(job.to)}`;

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
  await provider.send(job);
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
