import { getRedis } from '../config/redis';
import * as realtime from '../lib/realtime';
import { RiderModel } from '../models';
import { clearTestDb, startTestDb, stopTestDb } from '../test/db';
import { api, bearer, createRider, registerBusiness } from '../test/helpers';
import { geoKey } from './live-store';
import { ingestPings, type RiderRef } from './location.service';
import { markStaleRidersOffline, STALE_AFTER_MS } from './stale-riders.service';

beforeAll(startTestDb, 120_000);
afterAll(stopTestDb);

let ref: RiderRef;

beforeEach(async () => {
  await clearTestDb();
  const shop = await registerBusiness();
  const rider = await createRider(shop.ownerToken);
  ref = { businessId: shop.businessId, riderId: rider.riderId };
  await api().post('/me/duty/start').set(bearer(rider.riderToken)).expect(200);
  await ingestPings(ref, [
    { lat: 28.47, lng: 77.5, accuracy: 5, recordedAt: new Date().toISOString() },
  ]);
});

describe('markStaleRidersOffline', () => {
  it('leaves riders who pinged in the last 2 minutes alone', async () => {
    expect(await markStaleRidersOffline(Date.now() + STALE_AFTER_MS - 5_000)).toBe(0);
    expect((await RiderModel.findById(ref.riderId))?.status).toBe('available');
  });

  it('marks a rider offline after 2 minutes without a ping, and tells the dashboard', async () => {
    const emitSpy = jest.spyOn(realtime, 'emitRiderUpdate');

    expect(await markStaleRidersOffline(Date.now() + STALE_AFTER_MS + 5_000)).toBe(1);

    expect((await RiderModel.findById(ref.riderId))?.status).toBe('offline');
    expect(await getRedis().zrange(geoKey(ref.businessId), 0, -1)).toEqual([]);
    expect(emitSpy).toHaveBeenCalledWith(
      ref.businessId,
      expect.objectContaining({ riderId: ref.riderId, status: 'offline', lat: 28.47 }),
    );
    // Off the stale list now, and further pings are ignored until duty starts again.
    expect(await markStaleRidersOffline(Date.now() + 10 * STALE_AFTER_MS)).toBe(0);
    const result = await ingestPings(ref, [
      { lat: 28.47, lng: 77.5, recordedAt: new Date().toISOString() },
    ]);
    expect(result.reasons).toEqual({ off_duty: 1 });
    emitSpy.mockRestore();
  });
});
