import type { Redis } from 'ioredis';
import RedisMock from 'ioredis-mock';
import { distanceMeters } from '../lib/geo';

/**
 * An in-memory Redis for tests. ioredis-mock has no GEO commands, so GEOADD/GEOPOS/GEOSEARCH
 * (FROMLONLAT … BYRADIUS … km ASC WITHDIST only) are stubbed:
 * a GEO set is a sorted set in real Redis too, and positions go in a side hash.
 */
export function createTestRedis(): Redis {
  // ioredis-mock implements the ioredis API (minus GEO), so it can stand in for Redis.
  const redis = new RedisMock() as unknown as Redis;
  const geo = {
    geoadd: async (key: string, lng: number, lat: number, member: string): Promise<number> => {
      await redis.hset(`${key}:pos`, member, `${lng},${lat}`);
      return redis.zadd(key, 0, member);
    },
    geopos: async (key: string, member: string): Promise<([string, string] | null)[]> => {
      const pos =
        (await redis.zscore(key, member)) === null ? null : await redis.hget(`${key}:pos`, member);
      return [pos ? (pos.split(',') as [string, string]) : null];
    },
    geosearch: async (
      key: string,
      _from: 'FROMLONLAT',
      lng: number,
      lat: number,
      _by: 'BYRADIUS',
      radius: number,
      _unit: 'km',
    ): Promise<[string, string][]> => {
      const members = await redis.zrange(key, 0, -1);
      const rows: [string, number][] = [];
      for (const member of members) {
        const pos = await redis.hget(`${key}:pos`, member);
        if (!pos) continue;
        const [mLng, mLat] = pos.split(',').map(Number);
        const km = distanceMeters({ lat, lng }, { lat: mLat ?? 0, lng: mLng ?? 0 }) / 1000;
        if (km <= radius) rows.push([member, km]);
      }
      return rows.sort((a, b) => a[1] - b[1]).map(([m, km]) => [m, km.toFixed(4)]);
    },
  };
  // ioredis-mock has no status; getRedis() needs 'ready'. Tests set another one to play an outage.
  return Object.assign(redis, geo, { status: 'ready' as const });
}
