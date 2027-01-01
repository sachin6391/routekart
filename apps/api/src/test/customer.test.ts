import { LOGIN_OTP_MAX_SENDS } from '@routekart/shared';
import { CustomerModel, CustomerOtpModel, CustomerSessionModel, OrderModel } from '../models';
import { requestLoginOtp, verifyLoginOtp } from '../services/customer-auth.service';
import { setNotificationQueue, type NotificationJob } from '../services/notification.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import { api, bearer, createOrder, registerBusiness, type TestBusiness } from './helpers';

const PHONE = '9876543210';
const MINUTE = 60_000;

let sent: NotificationJob[] = [];
let shop: TestBusiness;
let slug: string;

beforeAll(startTestDb, 120_000);
afterAll(async () => {
  setNotificationQueue(null);
  await stopTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  sent = [];
  setNotificationQueue(async (job) => {
    sent.push(job);
  });
  shop = await registerBusiness('Sharma Medical');
  slug = 'sharma-medical';
});

const askOtp = (phone = PHONE, at = slug) => api().post(`/shop/${at}/login/otp`).send({ phone });
const verify = (otp: string, phone = PHONE, at = slug) =>
  api().post(`/shop/${at}/login/verify`).send({ phone, otp });
const lastOtp = (): string => sent[sent.length - 1]?.otp ?? '';
const wrongOtp = (): string => (lastOtp() === '000000' ? '111111' : '000000');

async function logIn(phone = PHONE, at = slug): Promise<string> {
  await askOtp(phone, at).expect(200);
  const res = await verify(lastOtp(), phone, at).expect(200);
  return res.body.token as string;
}

/** Saves an order for this phone, written the way a shop might write it. */
async function orderFor(business: TestBusiness, phone: string): Promise<string> {
  const { id, orderNo } = await createOrder(business.ownerToken);
  await OrderModel.updateOne({ _id: id }, { 'customer.phone': phone });
  return orderNo;
}

describe('GET /shop/:slug', () => {
  it('shows only public details', async () => {
    const res = await api().get(`/shop/${slug}`).expect(200);
    expect(Object.keys(res.body).sort()).toEqual(['address', 'name', 'phone', 'slug']);
    expect(res.body.name).toBe('Sharma Medical');
  });

  it('answers 404 for an unknown or malformed shop', async () => {
    await api().get('/shop/no-such-shop').expect(404);
    await api().get('/shop/Not%20A%20Slug').expect(404);
  });
});

describe('OTP login', () => {
  it('sends a 6-digit OTP by SMS and never returns it', async () => {
    const res = await askOtp('+91 98765 43210').expect(200);
    expect(res.body).toEqual({ resendAfterSeconds: 30, channel: 'sms' });
    expect(sent).toEqual([
      {
        kind: 'login-otp',
        to: PHONE,
        businessName: 'Sharma Medical',
        otp: expect.stringMatching(/^\d{6}$/),
      },
    ]);
    const saved = await CustomerOtpModel.findOne({ phone: PHONE });
    expect(saved?.otpHash).not.toContain(lastOtp());
  });

  it('logs in once per OTP and stores only the hash of the session token', async () => {
    const token = await logIn();
    expect(await CustomerModel.countDocuments({ businessId: shop.businessId })).toBe(1);
    const session = await CustomerSessionModel.findOne();
    expect(session?.tokenHash).not.toBe(token);

    const again = await verify(lastOtp()).expect(400);
    expect(again.body.error.code).toBe('OTP_EXPIRED');
  });

  it('stops after 5 wrong OTPs, even for the right one', async () => {
    await askOtp().expect(200);
    for (let left = 4; left >= 0; left--) {
      const res = await verify(wrongOtp()).expect(400);
      expect(res.body.error).toMatchObject({ code: 'WRONG_OTP', details: { attemptsLeft: left } });
    }
    const res = await verify(lastOtp()).expect(400);
    expect(res.body.error.code).toBe('OTP_EXPIRED');
  });

  it('gives parallel guesses no extra attempts', async () => {
    await askOtp().expect(200);
    const results = await Promise.all(Array.from({ length: 12 }, () => verify(wrongOtp())));
    expect(results.filter((r) => r.body.error.code === 'WRONG_OTP')).toHaveLength(5);
  });

  it('refuses an OTP after 5 minutes', async () => {
    await requestLoginOtp(slug, PHONE, Date.now() - 5 * MINUTE - 1000);
    const res = await verify(lastOtp()).expect(400);
    expect(res.body.error.code).toBe('OTP_EXPIRED');
  });

  it('limits SMS: one per 30 s, 5 per hour, and again after the hour', async () => {
    await askOtp().expect(200);
    const soon = await askOtp().expect(429);
    expect(soon.body.error.code).toBe('OTP_TOO_SOON');

    const start = Date.now();
    for (let i = 1; i < LOGIN_OTP_MAX_SENDS; i++)
      await requestLoginOtp(slug, PHONE, start + i * MINUTE);
    await expect(requestLoginOtp(slug, PHONE, start + 10 * MINUTE)).rejects.toMatchObject({
      code: 'OTP_LIMIT',
    });
    await requestLoginOtp(slug, PHONE, start + 61 * MINUTE);
    expect(sent).toHaveLength(LOGIN_OTP_MAX_SENDS + 1);
  });

  it('sends one SMS when two requests arrive together', async () => {
    const results = await Promise.all([askOtp(), askOtp()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(sent).toHaveLength(1);
  });

  it('checks the phone number and the OTP format', async () => {
    await askOtp('12345').expect(400);
    await verify('1234').expect(400);
    expect(sent).toHaveLength(0);
  });
});

describe('customer orders', () => {
  it('lists only orders with this phone, however the shop wrote it, newest first', async () => {
    const first = await orderFor(shop, PHONE);
    const second = await orderFor(shop, `+91${PHONE}`);
    await orderFor(shop, '9000000001');
    const token = await logIn();

    const res = await api().get(`/shop/${slug}/orders`).set(bearer(token)).expect(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((o: { orderNo: string }) => o.orderNo)).toEqual([second, first]);
    expect(Object.keys(res.body.items[0]).sort()).toEqual([
      'address',
      'amount',
      'createdAt',
      'id',
      'items',
      'orderNo',
      'paymentMode',
      'status',
      'trackingToken',
    ]);

    const me = await api().get(`/shop/${slug}/me`).set(bearer(token)).expect(200);
    expect(me.body).toEqual({ phone: PHONE, name: 'Ramesh', address: expect.any(String) });
  });

  it('works for someone who never ordered', async () => {
    const token = await logIn();
    const res = await api().get(`/shop/${slug}/orders`).set(bearer(token)).expect(200);
    expect(res.body).toMatchObject({ items: [], total: 0 });
    const me = await api().get(`/shop/${slug}/me`).set(bearer(token)).expect(200);
    expect(me.body.name).toBeNull();
  });

  it('keeps shops apart: a session and an OTP work at one shop only', async () => {
    const other = await registerBusiness('Green Bakery');
    await orderFor(other, PHONE);
    const token = await logIn();
    await api().get('/shop/green-bakery/orders').set(bearer(token)).expect(401);
    const res = await api().get(`/shop/${slug}/orders`).set(bearer(token)).expect(200);
    expect(res.body.total).toBe(0);

    await requestLoginOtp(slug, PHONE, Date.now() + MINUTE);
    await verify(lastOtp(), PHONE, 'green-bakery').expect(400);
  });

  it('never mixes customer and staff logins', async () => {
    const token = await logIn();
    for (const path of ['/orders', '/riders', '/auth/me', '/me/orders'])
      await api().get(path).set(bearer(token)).expect(401);
    await api().get(`/shop/${slug}/orders`).set(bearer(shop.ownerToken)).expect(401);
    await api().get(`/shop/${slug}/orders`).expect(401);
  });

  it('ends on logout and when the session expires', async () => {
    const token = await logIn();
    await api().post(`/shop/${slug}/logout`).set(bearer(token)).expect(204);
    await api().get(`/shop/${slug}/orders`).set(bearer(token)).expect(401);

    const past = Date.now() - 31 * 24 * 60 * MINUTE;
    await requestLoginOtp(slug, '9876500000', past);
    const old = await verifyLoginOtp(slug, { phone: '9876500000', otp: lastOtp() }, past);
    await api().get(`/shop/${slug}/orders`).set(bearer(old.token)).expect(401);
  });
});
