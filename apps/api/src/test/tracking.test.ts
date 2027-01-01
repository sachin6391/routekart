import {
  TRACK_EVENTS,
  TRACK_NAMESPACE,
  type PublicTracking,
  type TrackLocationUpdate,
} from '@routekart/shared';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { verifyOtp } from '../lib/otp';
import { setRealtimeServer } from '../lib/realtime';
import { OrderModel } from '../models';
import { setNotificationQueue, type OutForDeliveryJob } from '../services/notification.service';
import { attachSocketServer } from '../socket/socket-server';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import {
  api,
  app,
  assign,
  bearer,
  createOrder,
  createRider,
  registerBusiness,
  setStatus,
  type TestBusiness,
  type TestRider,
} from './helpers';

let httpServer: HttpServer;
let io: Server;
let url: string;
const sockets: Socket[] = [];
let queued: OutForDeliveryJob[] = [];

beforeAll(async () => {
  await startTestDb();
  httpServer = createServer(app);
  io = attachSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
}, 120_000);

afterAll(async () => {
  setRealtimeServer(null);
  setNotificationQueue(null);
  await io.close();
  await stopTestDb();
});

let shop: TestBusiness;
let rider: TestRider;
let order: { id: string; orderNo: string; token: string };

beforeEach(async () => {
  await clearTestDb();
  queued = [];
  setNotificationQueue(async (job) => {
    if (job.kind === 'out-for-delivery') queued.push(job);
  });
  shop = await registerBusiness('Sharma Medical');
  rider = await createRider(shop.ownerToken);
  const created = await createOrder(shop.ownerToken);
  const full = await api().get(`/orders/${created.id}`).set(bearer(shop.ownerToken)).expect(200);
  order = { ...created, token: full.body.trackingToken as string };
});

afterEach(() => {
  sockets.splice(0).forEach((s) => s.disconnect());
});

/** A ping about 1 km from the customer in helpers.createOrder (Vijay Nagar, Indore). */
const ping = (extra: Record<string, unknown> = {}) => ({
  lat: 22.7443,
  lng: 75.8937,
  accuracy: 8,
  recordedAt: new Date().toISOString(),
  ...extra,
});

async function sendOutForDelivery(): Promise<void> {
  await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
  await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
  await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
}

async function startDutyAndPing(): Promise<void> {
  await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
  await api()
    .post('/me/locations')
    .set(bearer(rider.riderToken))
    .send({ pings: [ping()] })
    .expect(200);
}

/** Delivers with the OTP from the queued SMS, standing about 1 km away (ping()). */
async function deliverWithOtp(): Promise<void> {
  const otp = queued.at(-1)?.otp ?? '';
  await api()
    .post(`/orders/${order.id}/deliver`)
    .set(bearer(rider.riderToken))
    .send({ method: 'otp', otp, lat: 22.7443, lng: 75.8937, codCollected: true })
    .expect(200);
}

const track = (token = order.token) => api().get(`/track/${token}`);

function openTrackSocket(token: string): Socket {
  const socket = connect(`${url}${TRACK_NAMESPACE}`, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(socket);
  return socket;
}

function nextEvent<T>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve, reject) => {
    socket.once(event, resolve);
    socket.once('connect_error', reject);
  });
}

describe('order create', () => {
  it('gives the order a tracking token but never shows OTP state', async () => {
    expect(order.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const res = await api().get(`/orders/${order.id}`).set(bearer(shop.ownerToken)).expect(200);
    expect(res.body).not.toHaveProperty('otpHash');
    expect(res.body).not.toHaveProperty('otpAttempts');
    const saved = await OrderModel.findById(order.id).select('+otpHash');
    expect(saved?.otpHash).toMatch(/^\$2[aby]\$/);
  });
});

describe('GET /track/:token', () => {
  it('returns only safe fields', async () => {
    await sendOutForDelivery();
    await startDutyAndPing();
    const res = await track().expect(200);
    const body = res.body as PublicTracking;

    expect(Object.keys(body).sort()).toEqual([
      'business',
      'destination',
      'eta',
      'history',
      'orderNo',
      'rider',
      'riderLocation',
      'status',
    ]);
    expect(body.orderNo).toBe(order.orderNo);
    expect(body.business.name).toBe('Sharma Medical');
    expect(body.rider).toEqual({ firstName: 'Rider' });
    expect(body.history.map((h) => h.status)).toEqual([
      'CREATED',
      'ASSIGNED',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
    ]);
    expect(body.eta).toEqual({ distanceKm: 1.3, etaMinutes: 4 });

    const text = JSON.stringify(body);
    const saved = await OrderModel.findById(order.id).select('+otpHash');
    for (const secret of [
      saved?.customer?.phone,
      saved?.customer?.address,
      saved?.otpHash,
      'Paracetamol',
      shop.ownerPhone,
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toMatch(/"by"|userId|"amount"|"items"|"address"|"otp/i);
  });

  it('hides the rider location before OUT_FOR_DELIVERY', async () => {
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    await startDutyAndPing();
    const body = (await track().expect(200)).body as PublicTracking;
    expect(body.status).toBe('ASSIGNED');
    expect(body.riderLocation).toBeNull();
    expect(body.eta).toBeNull();
  });

  it('stops showing the rider location after DELIVERED', async () => {
    await sendOutForDelivery();
    await startDutyAndPing();
    expect(((await track().expect(200)).body as PublicTracking).riderLocation).not.toBeNull();

    await deliverWithOtp();
    const body = (await track().expect(200)).body as PublicTracking;
    expect(body.status).toBe('DELIVERED');
    expect(body.riderLocation).toBeNull();
    expect(body.eta).toBeNull();
  });

  it('answers 404 with no detail for an unknown or malformed token', async () => {
    const flipped = (order.token[0] === 'A' ? 'B' : 'A') + order.token.slice(1);
    for (const token of [flipped, 'short', `${order.token}x`]) {
      const res = await track(token).expect(404);
      expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    }
  });

  it('needs no login', async () => {
    await track().expect(200);
  });
});

describe('out-for-delivery notification', () => {
  it('queues one SMS whose OTP matches the saved hash', async () => {
    await sendOutForDelivery();
    expect(queued).toHaveLength(1);
    const [job] = queued;
    if (!job) throw new Error('no job queued');
    expect(job.orderNo).toBe(order.orderNo);
    expect(job.businessName).toBe('Sharma Medical');
    expect(job.trackUrl.endsWith(`/track/${order.token}`)).toBe(true);
    expect(job.otp).toMatch(/^\d{4}$/);

    const saved = await OrderModel.findById(order.id).select('+otpHash');
    expect(await verifyOtp(job.otp, saved?.otpHash ?? '')).toBe(true);
  });

  it('never returns the OTP in the status response', async () => {
    await assign(shop.ownerToken, order.id, rider.riderId).expect(200);
    await setStatus(rider.riderToken, order.id, 'PICKED_UP').expect(200);
    const res = await setStatus(rider.riderToken, order.id, 'OUT_FOR_DELIVERY').expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/"otp/i);
  });
});

describe('socket /track', () => {
  it('rejects an unknown token', async () => {
    const socket = openTrackSocket('A'.repeat(22));
    await expect(nextEvent(socket, 'connect')).rejects.toThrow('not_found');
  });

  it('sends a snapshot, then live locations and status changes', async () => {
    await sendOutForDelivery();
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);

    const socket = openTrackSocket(order.token);
    const first = await nextEvent<PublicTracking>(socket, TRACK_EVENTS.STATUS);
    expect(first.status).toBe('OUT_FOR_DELIVERY');

    const moved = nextEvent<TrackLocationUpdate>(socket, TRACK_EVENTS.LOCATION);
    await api()
      .post('/me/locations')
      .set(bearer(rider.riderToken))
      .send({ pings: [ping()] })
      .expect(200);
    expect(await moved).toEqual(
      expect.objectContaining({
        lat: 22.7443,
        lng: 75.8937,
        eta: { distanceKm: 1.3, etaMinutes: 4 },
      }),
    );

    const delivered = nextEvent<PublicTracking>(socket, TRACK_EVENTS.STATUS);
    const closed = nextEvent<string>(socket, 'disconnect');
    await deliverWithOtp();
    expect((await delivered).status).toBe('DELIVERED');
    expect(await closed).toBe('io server disconnect');
  });
});
