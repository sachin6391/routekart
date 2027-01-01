import { OTP_MAX_ATTEMPTS } from '@routekart/shared';
import { BusinessModel, OrderModel } from '../models';
import { setNotificationQueue, type NotificationJob } from '../services/notification.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import {
  api,
  assign,
  bearer,
  createOrder,
  createRider,
  CUSTOMER_PIN,
  registerBusiness,
  setStatus,
  type TestBusiness,
  type TestRider,
} from './helpers';

beforeAll(startTestDb, 120_000);
afterAll(async () => {
  setNotificationQueue(null);
  await stopTestDb();
});

let shop: TestBusiness;
let rider: TestRider;
let otherRider: TestRider;
let queued: NotificationJob[];

beforeEach(async () => {
  await clearTestDb();
  queued = [];
  setNotificationQueue(async (job) => {
    queued.push(job);
  });
  shop = await registerBusiness();
  rider = await createRider(shop.ownerToken);
  otherRider = await createRider(shop.ownerToken);
});

const [PIN_LNG, PIN_LAT] = CUSTOMER_PIN;
/** At the customer's door. */
const atDoor = { lat: PIN_LAT, lng: PIN_LNG };
/** About 1 km south of the customer. */
const oneKmAway = { lat: PIN_LAT - 0.009, lng: PIN_LNG };

const photoUrl = (businessId: string) =>
  `https://res.cloudinary.com/routekart-test/image/upload/v1712345678/routekart/${businessId}/proofs/abc123.jpg`;

/** A COD order, out for delivery with `rider`; returns its id and the OTP from the SMS. */
async function outForDelivery(paymentMode: 'COD' | 'PREPAID' = 'COD') {
  const order = await createOrder(shop.ownerToken, { paymentMode });
  await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
  await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
  await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
  const otp = queued.at(-1)?.otp ?? '';
  return { id: order.id, otp };
}

const wrongOf = (otp: string) => (otp === '0000' ? '1111' : '0000');

function deliver(orderId: string, body: Record<string, unknown>, token = rider.riderToken) {
  return api()
    .post(`/orders/${orderId}/deliver`)
    .set(bearer(token))
    .send({ codCollected: true, ...atDoor, ...body });
}

describe('deliver with OTP', () => {
  it('delivers, saves the proof and frees the rider', async () => {
    const { id, otp } = await outForDelivery();
    const res = await deliver(id, { method: 'otp', otp }).expect(200);

    expect(res.body).toMatchObject({ farDelivery: false, distanceMeters: 0 });
    expect(res.body.order.status).toBe('DELIVERED');
    expect(res.body.order.proof).toMatchObject({
      method: 'otp',
      distanceMeters: 0,
      codCollected: true,
      riderLocation: { type: 'Point', coordinates: [PIN_LNG, PIN_LAT] },
      verifiedAt: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toMatch(/"otp(Hash|Attempts|LockedUntil)"/);

    const riders = await api().get('/riders').set(bearer(shop.ownerToken)).expect(200);
    expect(riders.body.items.find((r: { id: string }) => r.id === rider.riderId).activeOrders).toBe(
      0,
    );
    const saved = await OrderModel.findById(id).select('+otpHash');
    expect(saved?.otpHash).toBeUndefined(); // used up
  });

  it('counts wrong OTPs and locks after 5 for 15 minutes', async () => {
    const { id, otp } = await outForDelivery();
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
      const res = await deliver(id, { method: 'otp', otp: wrongOf(otp) }).expect(400);
      expect(res.body.error).toMatchObject({
        code: 'WRONG_OTP',
        details: { attemptsLeft: OTP_MAX_ATTEMPTS - i },
      });
    }
    const fifth = await deliver(id, { method: 'otp', otp: wrongOf(otp) }).expect(423);
    expect(fifth.body.error.code).toBe('OTP_LOCKED');
    expect(fifth.body.error.message).toMatch(/Try again in 15 min/);

    // Locked: even the right OTP is refused now.
    await deliver(id, { method: 'otp', otp }).expect(423);
    const saved = await OrderModel.findById(id);
    expect(saved?.status).toBe('OUT_FOR_DELIVERY');
    expect(saved?.otpAttempts).toBe(OTP_MAX_ATTEMPTS);
    expect(saved?.otpLockedUntil?.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
  });

  it('accepts the right OTP once the lock time is over', async () => {
    const { id, otp } = await outForDelivery();
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++)
      await deliver(id, { method: 'otp', otp: wrongOf(otp) });
    await OrderModel.updateOne({ _id: id }, { otpLockedUntil: new Date(Date.now() - 1000) });

    const res = await deliver(id, { method: 'otp', otp }).expect(200);
    expect(res.body.order.status).toBe('DELIVERED');
  });

  it('a right OTP after some wrong ones works and resets the count', async () => {
    const { id, otp } = await outForDelivery();
    await deliver(id, { method: 'otp', otp: wrongOf(otp) }).expect(400);
    await deliver(id, { method: 'otp', otp: wrongOf(otp) }).expect(400);
    await deliver(id, { method: 'otp', otp }).expect(200);
    expect((await OrderModel.findById(id))?.otpAttempts).toBe(0);
  });

  it('cannot be raced past the limit by many requests at once', async () => {
    const { id, otp } = await outForDelivery();
    const results = await Promise.all(
      Array.from({ length: 12 }, () => deliver(id, { method: 'otp', otp: wrongOf(otp) })),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 400).length).toBeLessThanOrEqual(OTP_MAX_ATTEMPTS - 1);
    expect(statuses.every((s) => s === 400 || s === 423)).toBe(true);
    const saved = await OrderModel.findById(id);
    expect(saved?.otpAttempts).toBe(OTP_MAX_ATTEMPTS);
    expect(saved?.otpLockedUntil).toBeInstanceOf(Date);
  });
});

describe('deliver with a photo', () => {
  it('accepts our Cloudinary photo with a note', async () => {
    const { id } = await outForDelivery();
    const res = await deliver(id, {
      method: 'photo',
      photoUrl: photoUrl(shop.businessId),
      note: 'Customer not answering, left with guard',
    }).expect(200);
    expect(res.body.order.proof).toMatchObject({
      method: 'photo',
      photoUrl: photoUrl(shop.businessId),
      note: 'Customer not answering, left with guard',
    });
    expect(res.body.order.statusHistory.at(-1).note).toBe(
      'Customer not answering, left with guard',
    );
  });

  it('rejects a photo from another domain or another business folder', async () => {
    const { id } = await outForDelivery();
    for (const url of [
      'https://evil.example.com/image/upload/v1/x.jpg',
      photoUrl('64b7f0c2a1b2c3d4e5f60719'),
    ]) {
      const res = await deliver(id, {
        method: 'photo',
        photoUrl: url,
        note: 'Left at door',
      }).expect(400);
      expect(res.body.error.code).toBe('INVALID_PHOTO_URL');
    }
    expect((await OrderModel.findById(id))?.status).toBe('OUT_FOR_DELIVERY');
  });

  it('needs a note', async () => {
    const { id } = await outForDelivery();
    await deliver(id, { method: 'photo', photoUrl: photoUrl(shop.businessId) }).expect(400);
  });

  it('is refused when the shop turned photo proof off', async () => {
    await BusinessModel.updateOne({ _id: shop.businessId }, { 'settings.allowPhotoProof': false });
    const { id } = await outForDelivery();
    await deliver(id, {
      method: 'photo',
      photoUrl: photoUrl(shop.businessId),
      note: 'Left at door',
    }).expect(403);
  });
});

describe('distance check', () => {
  it('flags a delivery far from the customer but still delivers it', async () => {
    const { id, otp } = await outForDelivery();
    const res = await deliver(id, { method: 'otp', otp, ...oneKmAway }).expect(200);
    expect(res.body.farDelivery).toBe(true);
    expect(res.body.distanceMeters).toBeGreaterThan(950);
    expect(res.body.distanceMeters).toBeLessThan(1050);
    expect(res.body.order).toMatchObject({ status: 'DELIVERED', flags: { farDelivery: true } });

    const flagged = await api()
      .get('/orders?flagged=true')
      .set(bearer(shop.ownerToken))
      .expect(200);
    expect(flagged.body.items.map((o: { id: string }) => o.id)).toEqual([id]);
  });

  it('uses the shop’s radius setting', async () => {
    await BusinessModel.updateOne(
      { _id: shop.businessId },
      { 'settings.deliveryRadiusMeters': 2000 },
    );
    const { id, otp } = await outForDelivery();
    const res = await deliver(id, { method: 'otp', otp, ...oneKmAway }).expect(200);
    expect(res.body.farDelivery).toBe(false);
  });
});

describe('who and when', () => {
  it('a rider cannot deliver another rider’s order', async () => {
    const { id, otp } = await outForDelivery();
    await deliver(id, { method: 'otp', otp }, otherRider.riderToken).expect(403);
  });

  it('owners cannot use the rider deliver endpoint', async () => {
    const { id, otp } = await outForDelivery();
    await deliver(id, { method: 'otp', otp }, shop.ownerToken).expect(403);
  });

  it('only from OUT_FOR_DELIVERY', async () => {
    const order = await createOrder(shop.ownerToken);
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
    await deliver(order.id, { method: 'otp', otp: '1234' }).expect(409);
  });

  it('COD needs codCollected; prepaid does not', async () => {
    const cod = await outForDelivery('COD');
    const res = await deliver(cod.id, { method: 'otp', otp: cod.otp, codCollected: false }).expect(
      400,
    );
    expect(res.body.error).toMatchObject({ code: 'COD_NOT_COLLECTED' });
    expect(res.body.error.message).toMatch(/Rs 81\.5|Rs 81.50/);
    // The OTP was not used up by a refused COD check.
    expect((await OrderModel.findById(cod.id))?.otpAttempts).toBe(0);

    const prepaid = await outForDelivery('PREPAID');
    await api()
      .post(`/orders/${prepaid.id}/deliver`)
      .set(bearer(rider.riderToken))
      .send({ method: 'otp', otp: prepaid.otp, ...atDoor })
      .expect(200);
  });
});

describe('GET /uploads/signature', () => {
  it('gives riders a signature for their business folder, without the secret', async () => {
    const res = await api().get('/uploads/signature').set(bearer(rider.riderToken)).expect(200);
    expect(res.body).toMatchObject({
      uploadUrl: 'https://api.cloudinary.com/v1_1/routekart-test/image/upload',
      apiKey: '123456789012345',
      folder: `routekart/${shop.businessId}/proofs`,
      timestamp: expect.any(Number),
      signature: expect.stringMatching(/^[a-f0-9]{40}$/),
    });
    expect(JSON.stringify(res.body)).not.toContain('test-cloudinary-secret');
  });

  it('is for riders only', async () => {
    await api().get('/uploads/signature').set(bearer(shop.ownerToken)).expect(403);
    await api().get('/uploads/signature').expect(401);
  });
});
