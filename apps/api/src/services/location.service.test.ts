import { getRedis } from '../config/redis';
import * as realtime from '../lib/realtime';
import { LocationPingModel, RiderModel } from '../models';
import { clearTestDb, startTestDb, stopTestDb } from '../test/db';
import { api, bearer, createRider, registerBusiness } from '../test/helpers';
import { geoKey, readLive, riderKey } from './live-store';
import { ingestPings, type RiderRef } from './location.service';

beforeAll(startTestDb, 120_000);
afterAll(stopTestDb);

// Greater Noida. 0.045° of latitude is about 5 km.
const BASE = { lat: 28.4744, lng: 77.504 };
const T0 = Date.now() - 10 * 60_000;
const at = (seconds: number): string => new Date(T0 + seconds * 1000).toISOString();
const ping = (seconds: number, extra: Record<string, unknown> = {}) => ({
  ...BASE,
  speed: 6,
  heading: 90,
  battery: 80,
  accuracy: 10,
  recordedAt: at(seconds),
  ...extra,
});

let ref: RiderRef;
let riderToken: string;
let emitSpy: jest.SpyInstance;

beforeEach(async () => {
  await clearTestDb();
  const shop = await registerBusiness();
  const rider = await createRider(shop.ownerToken);
  ref = { businessId: shop.businessId, riderId: rider.riderId };
  riderToken = rider.riderToken;
  emitSpy = jest.spyOn(realtime, 'emitRiderUpdate');
});

afterEach(() => emitSpy.mockRestore());

const startDuty = () => api().post('/me/duty/start').set(bearer(riderToken)).expect(200);
const historyCount = () => LocationPingModel.countDocuments({ 'meta.riderId': ref.riderId });

describe('locationService.ingestPings', () => {
  it('ignores pings when the rider is not on duty', async () => {
    const result = await ingestPings(ref, [ping(0)]);

    expect(result).toEqual({ accepted: 0, ignored: 1, reasons: { off_duty: 1 } });
    expect((await readLive(ref.riderId))?.lat).toBeUndefined();
    expect(await getRedis().zrange(geoKey(ref.businessId), 0, -1)).toEqual([]);
    expect(await historyCount()).toBe(0);
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it('on duty: saves the latest in Redis and the GEO index, emits it, and writes history', async () => {
    await startDuty();
    emitSpy.mockClear();

    const result = await ingestPings(ref, [ping(0)]);

    expect(result).toEqual({ accepted: 1, ignored: 0, reasons: {} });
    const hash = await getRedis().hgetall(riderKey(ref.riderId));
    expect(hash).toMatchObject({
      lat: String(BASE.lat),
      lng: String(BASE.lng),
      speed: '6',
      battery: '80',
      recordedAt: at(0),
    });
    expect(await getRedis().geopos(geoKey(ref.businessId), ref.riderId)).toEqual([
      [String(BASE.lng), String(BASE.lat)],
    ]);
    expect(emitSpy).toHaveBeenCalledWith(ref.businessId, {
      riderId: ref.riderId,
      name: 'Rider',
      status: 'available',
      lat: BASE.lat,
      lng: BASE.lng,
      speed: 6,
      battery: 80,
      recordedAt: at(0),
    });
    expect(await historyCount()).toBe(1);
    const rider = await RiderModel.findById(ref.riderId);
    expect(rider?.lastLocation?.coordinates).toEqual([BASE.lng, BASE.lat]);
    expect(rider?.lastSeenAt?.toISOString()).toBe(at(0));
  });

  it('ignores a 300 km/h jump from the last saved ping', async () => {
    await startDuty();
    await ingestPings(ref, [ping(0)]);

    // 5 km in 60 s is 300 km/h.
    const result = await ingestPings(ref, [ping(60, { lat: BASE.lat + 0.045 })]);

    expect(result).toEqual({ accepted: 0, ignored: 1, reasons: { jump: 1 } });
    const live = await readLive(ref.riderId);
    expect(live).toMatchObject({ lat: BASE.lat, recordedAt: at(0) });
  });

  it('accepts the same 5 km after 10 minutes (30 km/h)', async () => {
    await startDuty();
    await ingestPings(ref, [ping(0)]);

    const result = await ingestPings(ref, [ping(600, { lat: BASE.lat + 0.045 })]);

    expect(result.accepted).toBe(1);
  });

  it('ignores pings with accuracy worse than 100 m, and invalid pings', async () => {
    await startDuty();

    const result = await ingestPings(ref, [ping(0, { accuracy: 250 }), { lat: 'x' }]);

    expect(result).toEqual({ accepted: 0, ignored: 2, reasons: { inaccurate: 1, invalid: 1 } });
  });

  it('writes history and rider.lastLocation only once in 30 s', async () => {
    await startDuty();

    for (const seconds of [0, 10, 20]) {
      await ingestPings(ref, [ping(seconds, { lng: BASE.lng + seconds * 0.00005 })]);
    }
    expect(await historyCount()).toBe(1);
    expect((await RiderModel.findById(ref.riderId))?.lastSeenAt?.toISOString()).toBe(at(0));
    // Redis always has the newest ping.
    expect((await readLive(ref.riderId))?.recordedAt).toBe(at(20));

    await ingestPings(ref, [ping(31)]);
    expect(await historyCount()).toBe(2);
    expect((await RiderModel.findById(ref.riderId))?.lastSeenAt?.toISOString()).toBe(at(31));
  });

  it('takes a batch out of order and keeps one history point per 30 s', async () => {
    await startDuty();
    // Every 5 s for 90 s, shuffled: history at 0, 30, 60 and 90 s.
    const seconds = Array.from({ length: 19 }, (_, i) => i * 5).reverse();

    const result = await ingestPings(
      ref,
      seconds.map((s) => ping(s, { lng: BASE.lng + s * 0.00005 })),
    );

    expect(result.accepted).toBe(19);
    expect(await historyCount()).toBe(4);
    expect((await readLive(ref.riderId))?.recordedAt).toBe(at(90));
    expect(emitSpy).toHaveBeenCalledTimes(2); // duty start + one for the whole batch
  });

  it('ignores a ping older than the last saved one', async () => {
    await startDuty();
    await ingestPings(ref, [ping(30)]);

    const result = await ingestPings(ref, [ping(20)]);

    expect(result).toEqual({ accepted: 0, ignored: 1, reasons: { stale: 1 } });
  });
});
