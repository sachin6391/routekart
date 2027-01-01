import { customerPhoneSchema } from '@routekart/shared';
import { logger } from '../lib/logger';
import type {
  LoginOtpJob,
  NotificationJob,
  NotificationProvider,
  OutForDeliveryJob,
} from './notification.service';

const TIMEOUT_MS = 10_000;

/** Meta error codes that may pass by themselves: temporary faults and rate limits. */
const TEMPORARY_CODES = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056]);

/** Sending again cannot help (bad token, missing template, bad number), so the job must stop. */
export class PermanentNotificationError extends Error {}

export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
  language: string;
  loginTemplate: string;
  deliveryOtpTemplate: string;
  onTheWayTemplate: string;
}

type Fetch = typeof fetch;

const textParams = (values: string[]) => values.map((text) => ({ type: 'text', text }));

/** Meta's fixed shape for an OTP template: the code in the text and in the "Copy code" button. */
const otpComponents = (otp: string) => [
  { type: 'body', parameters: textParams([otp]) },
  { type: 'button', sub_type: 'url', index: '0', parameters: textParams([otp]) },
];

/** Meta refuses values with line breaks, tabs or long runs of spaces. */
const oneLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Any usual form of an Indian number, as WhatsApp wants it: 919876543210. */
function toWhatsAppNumber(phone: string): string {
  const parsed = customerPhoneSchema.safeParse(phone);
  if (!parsed.success) throw new PermanentNotificationError('Not an Indian mobile number');
  return `91${parsed.data}`;
}

/**
 * Meta's WhatsApp Cloud API. Businesses may write first only with templates approved by Meta;
 * docs/whatsapp.md lists the three used here. Codes need an "authentication" template, which may
 * not hold links or other text, so the delivery OTP and the tracking link are two messages.
 *
 * Success means Meta accepted the message. A number without WhatsApp is reported later, only
 * through webhooks, which RouteKart does not read.
 */
export class WhatsAppProvider implements NotificationProvider {
  readonly name = 'whatsapp';
  readonly channel = 'whatsapp' as const;

  constructor(
    private readonly config: WhatsAppConfig,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  async send(job: NotificationJob): Promise<void> {
    if (job.kind === 'login-otp') await this.sendLoginOtp(job);
    else await this.sendOutForDelivery(job);
  }

  private sendLoginOtp({ to, otp }: LoginOtpJob): Promise<void> {
    return this.sendTemplate(to, this.config.loginTemplate, otpComponents(otp));
  }

  /** The OTP matters most, so it goes first; a failed link must not send the OTP again. */
  private async sendOutForDelivery(job: OutForDeliveryJob): Promise<void> {
    await this.sendTemplate(job.to, this.config.deliveryOtpTemplate, otpComponents(job.otp));
    const values = [job.orderNo, job.businessName, job.trackUrl].map(oneLine);
    try {
      await this.sendTemplate(job.to, this.config.onTheWayTemplate, [
        { type: 'body', parameters: textParams(values) },
      ]);
    } catch (err) {
      logger.error(`[notify] tracking link for ${job.orderNo} not sent: ${(err as Error).message}`);
    }
  }

  private async sendTemplate(to: string, name: string, components: object[]): Promise<void> {
    const { apiVersion, phoneNumberId, token, language } = this.config;
    const body = {
      messaging_product: 'whatsapp',
      to: toWhatsAppNumber(to),
      type: 'template',
      template: { name, language: { code: language }, components },
    };
    let res: Response;
    try {
      res = await this.fetchFn(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch (err) {
      throw new Error(`WhatsApp request failed: ${(err as Error).message}`);
    }
    if (!res.ok) throw await toError(res, name);
  }
}

async function toError(res: Response, template: string): Promise<Error> {
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: number; message?: string };
  } | null;
  const code = body?.error?.code;
  const message = `WhatsApp refused ${template} (${res.status}, code ${code ?? '?'}): ${body?.error?.message ?? 'no details'}`;
  const temporary =
    res.status === 429 || res.status >= 500 || (code !== undefined && TEMPORARY_CODES.has(code));
  return temporary ? new Error(message) : new PermanentNotificationError(message);
}
