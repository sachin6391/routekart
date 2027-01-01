import type { RiderRoute, RiderSuggestion } from '@routekart/shared';
import { OrderModel, RiderModel } from '../models';
import { AUTO_ASSIGN_ATTEMPTS, runAutoAssignAttempt } from '../services/assignment.service';
import { setAutoAssignQueue, type AutoAssignJob } from '../services/auto-assign-queue';
import * as liveStore from '../services/live-store';
import { setNotificationQueue, type NotificationJob } from '../services/notification.service';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import {
  api,
  assign,
  bearer,
  createOrder,
  createRider,
  registerBusiness,
  setStatus,
  type TestBusiness,
  type TestRider,
} from './helpers';

beforeAll(startTestDb, 120_000);
afterAll(async () => {
  setAutoAssignQueue(null);
  setNotificationQueue(null);
  await stopTestDb();
});

/** The shop of helpers.registerBusiness (MG Road, Indore). */
const SHOP = { lat: 22.7196, lng: 75.8577 };
/** About `km` north of the shop. */
const northOfShop = (km: number) => ({ lat: SHOP.lat + km / 111.2, lng: SHOP.lng });

let shop: TestBusiness;
let autoJobs: AutoAssignJob[];
let sms: NotificationJob[];

beforeEach(async () => {
  await clearTestDb();
  autoJobs = [];
  sms = [];
  setAutoAssignQueue(async (job) => {
    autoJobs.push(job);
  });
  setNotificationQueue(async (job) => {
    sms.push(job);
  });
  shop = await registerBusiness();
});

/** A rider who started duty and sent one ping from `at`. */
async function riderOnDutyAt(at: { lat: number; lng: number }, maxOrders?: number) {
  const rider = await createRider(shop.ownerToken, maxOrders);
  await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
  await api()
    .post('/me/locations')
    .set(bearer(rider.riderToken))
    .send({ pings: [{ ...at, accuracy: 5, recordedAt: new Date().toISOString() }] })
    .expect(200);
  return rider;
}

const suggest = async (orderId: string): Promise<RiderSuggestion[]> =>
  (await api().get(`/orders/${orderId}/suggest-riders`).set(bearer(shop.ownerToken)).expect(200))
    .body.items;

const activeOrdersOf = async (riderId: string) =>
  (await RiderModel.findById(riderId))?.activeOrders;

describe('GET /orders/:id/suggest-riders', () => {
  it('ranks on-duty riders near the shop by distance + 1.5 × load', async () => {
    const near = await riderOnDutyAt(northOfShop(0.5));
    const mid = await riderOnDutyAt(northOfShop(2));
    await riderOnDutyAt(northOfShop(8)); // outside the 5 km radius
    const offDuty = await createRider(shop.ownerToken); // never started duty

    // Give the near rider 2 orders: 0.65 km + 1.5 × 2 = 3.65 > 2.6 km + 0 for `mid`.
    for (let i = 0; i < 2; i++) {
      const o = await createOrder(shop.ownerToken);
      await assign(shop.ownerToken, o.id, near.riderId).expect(200);
    }
    const order = await createOrder(shop.ownerToken);
    const items = await suggest(order.id);

    expect(items.map((s) => s.riderId)).toEqual([mid.riderId, near.riderId]);
    expect(items.map((s) => s.riderId)).not.toContain(offDuty.riderId);
    const [first, second] = items;
    expect(first).toMatchObject({ activeOrders: 0, maxOrders: 5, name: 'Rider' });
    expect(first?.distanceKm).toBeCloseTo(2.6, 1); // 2 km straight × 1.3
    expect(second?.activeOrders).toBe(2);
    expect(second?.score).toBeCloseTo((second?.distanceKm ?? 0) + 3, 1);
  });

  it('skips riders whose last ping is older than 2 minutes, and full riders', async () => {
    const stale = await riderOnDutyAt(northOfShop(0.5));
    const full = await riderOnDutyAt(northOfShop(1), 1);
    const o1 = await createOrder(shop.ownerToken);
    await assign(shop.ownerToken, o1.id, full.riderId).expect(200);
    await liveStore.markActive(shop.businessId, stale.riderId, Date.now() - 3 * 60_000);

    const order = await createOrder(shop.ownerToken);
    expect(await suggest(order.id)).toEqual([]);
  });

  it('uses the radius from settings', async () => {
    await riderOnDutyAt(northOfShop(3));
    const order = await createOrder(shop.ownerToken);
    expect(await suggest(order.id)).toHaveLength(1);
    await api()
      .patch('/settings')
      .set(bearer(shop.ownerToken))
      .send({ assignRadiusKm: 2 })
      .expect(200);
    expect(await suggest(order.id)).toHaveLength(0);
  });
});

describe('POST /orders/:id/auto-assign', () => {
  it('two orders racing for a rider with one free slot: one gets them, the other goes next', async () => {
    const near = await riderOnDutyAt(northOfShop(0.3), 1);
    const next = await riderOnDutyAt(northOfShop(1.5));
    const [a, b] = [await createOrder(shop.ownerToken), await createOrder(shop.ownerToken)];

    const results = await Promise.all(
      [a, b].map((o) => api().post(`/orders/${o.id}/auto-assign`).set(bearer(shop.ownerToken))),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const riders = results.map((r) => r.body.order.riderId).sort();
    expect(riders).toEqual([near.riderId, next.riderId].sort());
    expect(await activeOrdersOf(near.riderId)).toBe(1);
    expect(await activeOrdersOf(next.riderId)).toBe(1);
  });

  it('never assigns the same order twice', async () => {
    await riderOnDutyAt(northOfShop(0.3));
    await riderOnDutyAt(northOfShop(0.6));
    const order = await createOrder(shop.ownerToken);
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        api().post(`/orders/${order.id}/auto-assign`).set(bearer(shop.ownerToken)),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const saved = await OrderModel.findById(order.id);
    expect(saved?.statusHistory.filter((h) => h.to === 'ASSIGNED')).toHaveLength(1);
    const total = (await RiderModel.find({ businessId: shop.businessId })).reduce(
      (sum, r) => sum + r.activeOrders,
      0,
    );
    expect(total).toBe(1);
  });

  it('answers 409 when no rider is free', async () => {
    const order = await createOrder(shop.ownerToken);
    const res = await api()
      .post(`/orders/${order.id}/auto-assign`)
      .set(bearer(shop.ownerToken))
      .expect(409);
    expect(res.body.error.code).toBe('NO_RIDER_AVAILABLE');
  });
});

describe('auto mode', () => {
  beforeEach(async () => {
    await api()
      .patch('/settings')
      .set(bearer(shop.ownerToken))
      .send({ autoAssign: 'auto' })
      .expect(200);
  });

  it('queues a job when an order is created, which assigns the nearest rider', async () => {
    const rider = await riderOnDutyAt(northOfShop(1));
    const order = await createOrder(shop.ownerToken);
    expect(autoJobs).toEqual([{ businessId: shop.businessId, orderId: order.id }]);

    expect(await runAutoAssignAttempt(autoJobs[0] as AutoAssignJob, 1)).toBe('assigned');
    const saved = await OrderModel.findById(order.id);
    expect(saved).toMatchObject({ status: 'ASSIGNED' });
    expect(saved?.riderId?.toString()).toBe(rider.riderId);
    const entry = saved?.statusHistory.at(-1);
    expect(entry).toMatchObject({ to: 'ASSIGNED', auto: true });
    expect(entry?.by).toBeUndefined();
  });

  it('retries while no rider is free, then flags needsManualAssign', async () => {
    const order = await createOrder(shop.ownerToken);
    const job = autoJobs[0] as AutoAssignJob;
    for (let attempt = 1; attempt < AUTO_ASSIGN_ATTEMPTS; attempt++)
      expect(await runAutoAssignAttempt(job, attempt)).toBe('retry');
    expect(await runAutoAssignAttempt(job, AUTO_ASSIGN_ATTEMPTS)).toBe('flagged');

    const listed = await api()
      .get('/orders?needsManualAssign=true')
      .set(bearer(shop.ownerToken))
      .expect(200);
    expect(listed.body.items.map((o: { id: string }) => o.id)).toEqual([order.id]);
    expect(listed.body.items[0].needsManualAssign).toBe(true);

    // Assigning by hand clears the flag.
    const rider = await createRider(shop.ownerToken);
    const res = await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    expect(res.body.needsManualAssign).toBeUndefined();
  });

  it('stops when someone assigned the order meanwhile', async () => {
    const order = await createOrder(shop.ownerToken);
    const rider = await createRider(shop.ownerToken);
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    expect(await runAutoAssignAttempt(autoJobs[0] as AutoAssignJob, 1)).toBe('not-waiting');
  });

  it('frees the rider’s slot when the order is delivered', async () => {
    const rider = await riderOnDutyAt(northOfShop(0.5));
    const order = await createOrder(shop.ownerToken, { paymentMode: 'PREPAID' });
    await runAutoAssignAttempt(autoJobs[0] as AutoAssignJob, 1);
    expect(await activeOrdersOf(rider.riderId)).toBe(1);

    await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
    await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
    await api()
      .post(`/orders/${order.id}/deliver`)
      .set(bearer(rider.riderToken))
      .send({ method: 'otp', otp: sms.at(-1)?.otp, lat: 22.7533, lng: 75.8937 })
      .expect(200);
    expect(await activeOrdersOf(rider.riderId)).toBe(0);
  });
});

describe('PATCH /settings', () => {
  it('changes only what is sent, for owners only', async () => {
    const res = await api()
      .patch('/settings')
      .set(bearer(shop.ownerToken))
      .send({ autoAssign: 'suggest', loadWeight: 2 })
      .expect(200);
    expect(res.body.settings).toMatchObject({
      autoAssign: 'suggest',
      loadWeight: 2,
      assignRadiusKm: 5,
      allowPhotoProof: true,
    });
    const rider: TestRider = await createRider(shop.ownerToken);
    await api()
      .patch('/settings')
      .set(bearer(rider.riderToken))
      .send({ loadWeight: 1 })
      .expect(403);
  });

  it('rejects bad or empty input', async () => {
    for (const body of [{}, { autoAssign: 'always' }, { assignRadiusKm: 0 }, { otpHash: 'x' }])
      await api().patch('/settings').set(bearer(shop.ownerToken)).send(body).expect(400);
  });
});

describe('routes', () => {
  /** Customer pins east of the shop, at about `km`. */
  const eastOfShop = (km: number): [number, number] => [SHOP.lng + km / 102.6, SHOP.lat];

  async function riderWithOrders(kms: number[]) {
    const rider = await riderOnDutyAt(northOfShop(0.2));
    const orders: { id: string; orderNo: string }[] = [];
    for (const km of kms) {
      const o = await createOrder(shop.ownerToken, { paymentMode: 'PREPAID', pin: eastOfShop(km) });
      await assign(shop.ownerToken, o.id, rider.riderId).expect(200);
      orders.push(o);
    }
    return { rider, orders };
  }

  it('visits stops nearest first, starting from the shop before pickup', async () => {
    const { rider, orders } = await riderWithOrders([3, 1, 2]);
    const res = await api().get('/me/route').set(bearer(rider.riderToken)).expect(200);
    const route = res.body as RiderRoute;

    expect(route.start).toMatchObject({ kind: 'shop', lat: SHOP.lat, lng: SHOP.lng });
    expect(route.stops.map((s) => s.orderId)).toEqual([
      orders[1]?.id,
      orders[2]?.id,
      orders[0]?.id,
    ]);
    expect(route.stops.map((s) => s.seq)).toEqual([1, 2, 3]);
    const etas = route.stops.map((s) => s.etaMinutes ?? 0);
    expect(etas).toEqual([...etas].sort((a, b) => a - b));
    expect(route.totalDistanceKm).toBeCloseTo(3.9, 0); // 3 km out, straight × 1.3
    expect(route.distanceSource).toBe('estimate');
  });

  it('is recomputed when the rider’s orders change, and starts from the rider once on the road', async () => {
    const { rider, orders } = await riderWithOrders([1, 2]);
    await api().get('/me/route').set(bearer(rider.riderToken)).expect(200);
    const [first] = orders;
    await setStatus(rider.riderToken, first?.id ?? '', 'PICKED_UP').expect(200);
    await setStatus(shop.ownerToken, orders[1]?.id ?? '', 'CANCELLED').expect(200);

    const route = (await api().get('/me/route').set(bearer(rider.riderToken)).expect(200))
      .body as RiderRoute;
    expect(route.start.kind).toBe('rider');
    expect(route.stops.map((s) => s.orderId)).toEqual([first?.id]);
  });

  it('owners see any rider’s route of their shop only', async () => {
    const { rider } = await riderWithOrders([1]);
    const res = await api()
      .get(`/riders/${rider.riderId}/route`)
      .set(bearer(shop.ownerToken))
      .expect(200);
    expect(res.body.stops).toHaveLength(1);
    const other = await registerBusiness('Other shop');
    await api().get(`/riders/${rider.riderId}/route`).set(bearer(other.ownerToken)).expect(404);
  });

  it('an empty route for a rider with no orders', async () => {
    const rider = await createRider(shop.ownerToken);
    const res = await api().get('/me/route').set(bearer(rider.riderToken)).expect(200);
    expect(res.body).toMatchObject({ stops: [], totalDistanceKm: 0, totalMinutes: 0 });
  });
});
