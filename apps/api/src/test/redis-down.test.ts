import type { Redis } from 'ioredis';
import { getRedis } from '../config/redis';
import { readDeliveries } from '../services/live-store';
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

/** The API while Redis is down: saved changes succeed, live features answer 503, nothing hangs. */

let redis: Redis;
const setRedisStatus = (status: Redis['status']): void => {
  redis.status = status;
};

beforeAll(async () => {
  redis = getRedis();
  await startTestDb();
}, 120_000);
afterAll(stopTestDb);

let shop: TestBusiness;
let rider: TestRider;

beforeEach(async () => {
  await clearTestDb();
  shop = await registerBusiness();
  rider = await createRider(shop.ownerToken);
  setRedisStatus('reconnecting');
});
afterEach(() => setRedisStatus('ready'));

const ping = (recordedAt = new Date()) => ({
  lat: 28.4744,
  lng: 77.504,
  accuracy: 8,
  recordedAt: recordedAt.toISOString(),
});
const sendPing = () =>
  api()
    .post('/me/locations')
    .set(bearer(rider.riderToken))
    .send({ pings: [ping()] });

describe('while Redis is down', () => {
  it('starts and stops duty, and lists riders from MongoDB', async () => {
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    const live = await api().get('/riders/live').set(bearer(shop.ownerToken)).expect(200);
    expect(live.body.items[0]).toMatchObject({ riderId: rider.riderId, status: 'available' });
    await api().post('/me/duty/stop').set(bearer(rider.riderToken)).expect(200);
  });

  it('changes a rider status from the dashboard', async () => {
    await api()
      .patch(`/riders/${rider.riderId}/status`)
      .set(bearer(shop.ownerToken))
      .send({ status: 'available' })
      .expect(200);
  });

  it('assigns an order and takes it out for delivery, and the tracking page works', async () => {
    const order = await createOrder(shop.ownerToken);
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
    const out = await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
    await api().get(`/track/${out.body.trackingToken}`).expect(200);
    await api().get('/me/route').set(bearer(rider.riderToken)).expect(200);
  });

  it('answers 503 for pings and suggestions', async () => {
    const order = await createOrder(shop.ownerToken);
    const pings = await sendPing().expect(503);
    expect(pings.body.error.code).toBe('SERVICE_UNAVAILABLE');
    await api().get(`/orders/${order.id}/suggest-riders`).set(bearer(shop.ownerToken)).expect(503);
  });
});

describe('after Redis is back', () => {
  it('rebuilds status and deliveries that changed during the outage', async () => {
    // Redis knows the rider as off duty, with no deliveries, before it goes down.
    setRedisStatus('ready');
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    await api().post('/me/duty/stop').set(bearer(rider.riderToken)).expect(200);
    setRedisStatus('reconnecting');

    const order = await createOrder(shop.ownerToken);
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
    await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);

    setRedisStatus('ready');
    const res = await sendPing().expect(200);
    expect(res.body.accepted).toBe(1);
    expect((await readDeliveries(rider.riderId)).map((d) => d.orderId)).toEqual([order.id]);
  });
});
