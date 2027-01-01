import { SOCKET_EVENTS, type RiderLive, type RiderLiveUpdate } from '@routekart/shared';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { setRealtimeServer } from '../lib/realtime';
import { attachSocketServer } from '../socket/socket-server';
import { clearTestDb, startTestDb, stopTestDb } from './db';
import {
  api,
  app,
  bearer,
  createRider,
  registerBusiness,
  type TestBusiness,
  type TestRider,
} from './helpers';

let httpServer: HttpServer;
let io: Server;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  await startTestDb();
  httpServer = createServer(app);
  io = attachSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
}, 120_000);

afterAll(async () => {
  setRealtimeServer(null);
  await io.close();
  await stopTestDb();
});

let shop: TestBusiness;
let rider: TestRider;

beforeEach(async () => {
  await clearTestDb();
  shop = await registerBusiness();
  rider = await createRider(shop.ownerToken);
});

afterEach(() => {
  sockets.splice(0).forEach((s) => s.disconnect());
});

const ping = (extra: Record<string, unknown> = {}) => ({
  lat: 28.4744,
  lng: 77.504,
  speed: 5,
  battery: 64,
  accuracy: 8,
  recordedAt: new Date().toISOString(),
  ...extra,
});

function openSocket(token: string): Socket {
  const socket = connect(url, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(socket);
  return socket;
}

function connected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
}

const liveRiders = async (token: string): Promise<RiderLive[]> =>
  (await api().get('/riders/live').set(bearer(token)).expect(200)).body.items;

describe('duty', () => {
  it('start makes the rider available, stop makes them offline', async () => {
    const start = await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    expect(start.body).toEqual({ riderId: rider.riderId, status: 'available' });
    expect((await liveRiders(shop.ownerToken))[0]?.status).toBe('available');

    await api().post('/me/duty/stop').set(bearer(rider.riderToken)).expect(200);
    expect((await liveRiders(shop.ownerToken))[0]?.status).toBe('offline');
  });

  it('is for riders only', async () => {
    await api().post('/me/duty/start').set(bearer(shop.ownerToken)).expect(403);
  });
});

describe('POST /me/locations and GET /riders/live', () => {
  it('saves a batch and shows the latest location to the owner only', async () => {
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    const res = await api()
      .post('/me/locations')
      .set(bearer(rider.riderToken))
      .send({ pings: [ping()] })
      .expect(200);
    expect(res.body).toEqual({ accepted: 1, ignored: 0, reasons: {} });

    expect(await liveRiders(shop.ownerToken)).toEqual([
      expect.objectContaining({
        riderId: rider.riderId,
        name: 'Rider',
        status: 'available',
        lat: 28.4744,
        lng: 77.504,
        speed: 5,
        battery: 64,
        activeOrders: 0,
        maxOrders: 5,
      }),
    ]);

    const otherShop = await registerBusiness('Other shop');
    expect(await liveRiders(otherShop.ownerToken)).toEqual([]);
  });

  it('rejects a bad batch with 400', async () => {
    await api().post('/me/locations').set(bearer(rider.riderToken)).send({ pings: [] }).expect(400);
  });

  it('is not open to riders (live list) or owners (pings)', async () => {
    await api().get('/riders/live').set(bearer(rider.riderToken)).expect(403);
    await api()
      .post('/me/locations')
      .set(bearer(shop.ownerToken))
      .send({ pings: [ping()] })
      .expect(403);
  });
});

describe('Socket.io', () => {
  it('rejects a connection with an invalid token', async () => {
    const socket = openSocket('not-a-jwt');
    await expect(connected(socket)).rejects.toMatchObject({ message: 'unauthorized' });
  });

  it('sends a rider ping to owners of that business only', async () => {
    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
    const otherShop = await registerBusiness('Other shop');

    const owner = openSocket(shop.ownerToken);
    const otherOwner = openSocket(otherShop.ownerToken);
    const riderSocket = openSocket(rider.riderToken);
    await Promise.all([connected(owner), connected(otherOwner), connected(riderSocket)]);

    const otherSaw: unknown[] = [];
    otherOwner.on(SOCKET_EVENTS.BUSINESS_RIDER_UPDATE, (u) => otherSaw.push(u));
    const update = new Promise<RiderLiveUpdate>((resolve) =>
      owner.once(SOCKET_EVENTS.BUSINESS_RIDER_UPDATE, resolve),
    );

    const ack = await riderSocket.timeout(5_000).emitWithAck(SOCKET_EVENTS.RIDER_LOCATION, ping());

    expect(ack).toEqual({ accepted: 1, ignored: 0, reasons: {} });
    expect(await update).toMatchObject({
      riderId: rider.riderId,
      status: 'available',
      lat: 28.4744,
      lng: 77.504,
      battery: 64,
    });
    expect(otherSaw).toEqual([]);
  });

  it('tells the rider when their status changes', async () => {
    const riderSocket = openSocket(rider.riderToken);
    await connected(riderSocket);
    const status = new Promise((resolve) => riderSocket.once(SOCKET_EVENTS.RIDER_STATUS, resolve));

    await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);

    expect(await status).toEqual({ status: 'available' });
  });
});
