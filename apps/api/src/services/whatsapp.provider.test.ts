import { UnrecoverableError } from 'bullmq';
import { env, envSchema } from '../config/env';
import { processNotification } from '../jobs/notifications.job';
import {
  ConsoleProvider,
  createProvider,
  setNotificationProvider,
  type LoginOtpJob,
  type OutForDeliveryJob,
} from './notification.service';
import { PermanentNotificationError, WhatsAppProvider } from './whatsapp.provider';

const config = {
  token: 'test-token',
  phoneNumberId: '1234567890',
  apiVersion: 'v27.0',
  language: 'en',
  loginTemplate: 'login_tpl',
  deliveryOtpTemplate: 'delivery_tpl',
  onTheWayTemplate: 'way_tpl',
};
const login: LoginOtpJob = {
  kind: 'login-otp',
  to: '9876543210',
  businessName: 'Sharma Medical',
  otp: '012345',
};
const delivery: OutForDeliveryJob = {
  kind: 'out-for-delivery',
  to: '+91 98765 43210',
  orderNo: 'RK-1001',
  businessName: 'Sharma\n  Medical',
  trackUrl: 'https://shop.example/track/abc',
  otp: '0427',
};

const ok = () => Response.json({ messages: [{ id: 'wamid.1' }] });
const refused = (status: number, code: number) =>
  Response.json({ error: { code, message: 'No.' } }, { status });

/** A provider whose calls get these answers in turn. */
function setup(...answers: (() => Response)[]) {
  const fetchFn = jest.fn<Promise<Response>, Parameters<typeof fetch>>(() =>
    Promise.resolve((answers.shift() ?? ok)()),
  );
  const sentBody = (call: number): unknown =>
    JSON.parse(fetchFn.mock.calls[call]?.[1]?.body as string);
  return { provider: new WhatsAppProvider(config, fetchFn), fetchFn, sentBody };
}

const otpComponents = (otp: string) => [
  { type: 'body', parameters: [{ type: 'text', text: otp }] },
  { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: otp }] },
];

afterEach(() => setNotificationProvider(new ConsoleProvider()));

describe('WhatsAppProvider', () => {
  it('sends the login OTP with the login template', async () => {
    const { provider, fetchFn, sentBody } = setup();
    await provider.send(login);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe('https://graph.facebook.com/v27.0/1234567890/messages');
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer test-token',
    });
    expect(sentBody(0)).toEqual({
      messaging_product: 'whatsapp',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'login_tpl',
        language: { code: 'en' },
        components: otpComponents('012345'),
      },
    });
  });

  it('sends the delivery OTP, then the tracking link', async () => {
    const { provider, sentBody } = setup();
    await provider.send(delivery);
    expect(sentBody(0)).toMatchObject({
      to: '919876543210',
      template: { name: 'delivery_tpl', components: otpComponents('0427') },
    });
    expect(sentBody(1)).toMatchObject({
      template: {
        name: 'way_tpl',
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'RK-1001' },
              { type: 'text', text: 'Sharma Medical' },
              { type: 'text', text: 'https://shop.example/track/abc' },
            ],
          },
        ],
      },
    });
  });

  it('does not fail, and so does not repeat the OTP, when only the link fails', async () => {
    const { provider, fetchFn } = setup(ok, () => refused(400, 132001));
    await expect(provider.send(delivery)).resolves.toBeUndefined();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('asks for a retry on temporary errors', async () => {
    const answers = [
      () => refused(429, 4),
      () => refused(400, 130429),
      () => refused(500, 131000),
      () => new Response('<html>', { status: 502 }),
      () => {
        throw new Error('network down');
      },
    ];
    for (const answer of answers) {
      const err: unknown = await setup(answer)
        .provider.send(login)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(PermanentNotificationError);
    }
  });

  it('stops on errors a retry cannot fix, without the OTP or token in the message', async () => {
    for (const [status, code] of [
      [401, 190],
      [404, 132001],
      [400, 132000],
    ] as const) {
      const err = (await setup(() => refused(status, code))
        .provider.send(login)
        .catch((e: unknown) => e)) as Error;
      expect(err).toBeInstanceOf(PermanentNotificationError);
      expect(err.message).toContain(String(code));
      expect(err.message).not.toMatch(/012345|test-token/);
    }
  });

  it('refuses a number that is not an Indian mobile, without calling Meta', async () => {
    const { provider, fetchFn } = setup();
    await expect(provider.send({ ...login, to: '12345' })).rejects.toThrow(
      PermanentNotificationError,
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('processNotification', () => {
  it('tells BullMQ not to retry permanent errors only', async () => {
    setNotificationProvider(setup(() => refused(401, 190)).provider);
    await expect(processNotification(login)).rejects.toBeInstanceOf(UnrecoverableError);
    setNotificationProvider(setup(() => refused(500, 1)).provider);
    await expect(processNotification(login)).rejects.not.toBeInstanceOf(UnrecoverableError);
  });
});

describe('createProvider', () => {
  it('uses WhatsApp only when the keys are set', () => {
    expect(createProvider().name).toBe('console');
    const keys = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '123' };
    expect(createProvider({ ...env, ...keys }).name).toBe('whatsapp');
  });

  it('needs both keys or neither', () => {
    const parse = (extra: object) => envSchema.safeParse({ ...process.env, ...extra }).success;
    expect(parse({})).toBe(true);
    expect(parse({ WHATSAPP_TOKEN: 't' })).toBe(false);
    expect(parse({ WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '+91 98' })).toBe(false);
    expect(parse({ WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '123' })).toBe(true);
  });
});
