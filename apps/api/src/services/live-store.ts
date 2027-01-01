import { RIDER_STATUSES, type RiderStatus } from '@routekart/shared';
import { getRedis } from '../config/redis';

/**
 * All Redis access for live rider state.
 *
 *   rider:<riderId>           hash: businessId, name, status, lat, lng, speed, battery, recordedAt,
 *                             historyAt / dbAt (ms of the last history / MongoDB write)
 *   riders:geo:<businessId>   GEO set of on-duty riders, for "nearest rider" (Phase 4)
 *   riders:active             sorted set "<businessId>:<riderId>" → ms of the last ping;
 *                             the stale-riders job reads it
 */
const LIVE_TTL_SECONDS = 2 * 24 * 60 * 60;
const ACTIVE_KEY = 'riders:active';

export const riderKey = (riderId: string): string => `rider:${riderId}`;
export const geoKey = (businessId: string): string => `riders:geo:${businessId}`;
const activeMember = (businessId: string, riderId: string): string => `${businessId}:${riderId}`;

export interface LiveState {
  businessId: string;
  name: string;
  status: RiderStatus;
  lat?: number;
  lng?: number;
  /** m/s */
  speed?: number | null;
  battery?: number | null;
  recordedAt?: string;
  /** recordedAt (ms) of the last ping written to location history. */
  historyAt?: number;
  /** recordedAt (ms) of the last rider.lastLocation update in MongoDB. */
  dbAt?: number;
}

export interface LiveLocation {
  lat: number;
  lng: number;
  speed: number | null;
  battery: number | null;
  recordedAt: string;
  historyAt?: number;
  dbAt?: number;
}

const num = (v: string | undefined): number | undefined =>
  v === undefined || v === '' ? undefined : Number(v);
const nullableNum = (v: string | undefined): number | null => num(v) ?? null;
const isStatus = (v: string | undefined): v is RiderStatus =>
  v !== undefined && (RIDER_STATUSES as readonly string[]).includes(v);

function parseState(hash: Record<string, string>): LiveState | null {
  const { businessId, name, status } = hash;
  if (!businessId || !isStatus(status)) return null;
  return {
    businessId,
    name: name ?? '',
    status,
    lat: num(hash.lat),
    lng: num(hash.lng),
    speed: nullableNum(hash.speed),
    battery: nullableNum(hash.battery),
    recordedAt: hash.recordedAt || undefined,
    historyAt: num(hash.historyAt),
    dbAt: num(hash.dbAt),
  };
}

export async function readLive(riderId: string): Promise<LiveState | null> {
  return parseState(await getRedis().hgetall(riderKey(riderId)));
}

/** Like readLive, but null when Redis is down, for callers that can fall back to MongoDB. */
export async function readLiveOrNull(riderId: string): Promise<LiveState | null> {
  return readLive(riderId).catch(() => null);
}

/** Live state for many riders, in the same order (null where Redis has none). */
export async function readLiveMany(riderIds: string[]): Promise<(LiveState | null)[]> {
  if (riderIds.length === 0) return [];
  const pipeline = getRedis().pipeline();
  riderIds.forEach((id) => pipeline.hgetall(riderKey(id)));
  const results = (await pipeline.exec()) ?? [];
  return results.map(([err, hash]) => (err ? null : parseState(hash as Record<string, string>)));
}

export async function saveStatus(
  riderId: string,
  state: Pick<LiveState, 'businessId' | 'name' | 'status'>,
): Promise<void> {
  await getRedis()
    .multi()
    .hset(riderKey(riderId), {
      businessId: state.businessId,
      name: state.name,
      status: state.status,
    })
    .expire(riderKey(riderId), LIVE_TTL_SECONDS)
    .exec();
}

/** Puts a rider on the stale-check list, e.g. when they start duty (before the first ping). */
export async function markActive(businessId: string, riderId: string, atMs: number): Promise<void> {
  await getRedis().zadd(ACTIVE_KEY, atMs, activeMember(businessId, riderId));
}

export async function saveLocation(
  businessId: string,
  riderId: string,
  loc: LiveLocation,
): Promise<void> {
  const fields: Record<string, string | number> = {
    lat: loc.lat,
    lng: loc.lng,
    speed: loc.speed ?? '',
    battery: loc.battery ?? '',
    recordedAt: loc.recordedAt,
  };
  if (loc.historyAt !== undefined) fields.historyAt = loc.historyAt;
  if (loc.dbAt !== undefined) fields.dbAt = loc.dbAt;

  const redis = getRedis();
  await Promise.all([
    redis
      .multi()
      .hset(riderKey(riderId), fields)
      .expire(riderKey(riderId), LIVE_TTL_SECONDS)
      .zadd(ACTIVE_KEY, Date.now(), activeMember(businessId, riderId))
      .exec(),
    // GEOADD takes lng first, like GeoJSON.
    redis.geoadd(geoKey(businessId), loc.lng, loc.lat, riderId),
  ]);
}

/** Off duty: keeps the last position (shown grey on the map) but leaves the GEO index. */
export async function setOffline(businessId: string, riderId: string): Promise<void> {
  await getRedis()
    .multi()
    .hset(riderKey(riderId), 'status', 'offline')
    .zrem(ACTIVE_KEY, activeMember(businessId, riderId))
    .zrem(geoKey(businessId), riderId)
    .exec();
}

export interface ActiveRider {
  businessId: string;
  riderId: string;
}

/** Riders on the stale-check list whose last ping is older than `cutoffMs`. */
export async function findStale(cutoffMs: number): Promise<ActiveRider[]> {
  const members = await getRedis().zrangebyscore(ACTIVE_KEY, '-inf', cutoffMs);
  return members.flatMap((m) => {
    const [businessId, riderId] = m.split(':');
    return businessId && riderId ? [{ businessId, riderId }] : [];
  });
}

/** ms of the rider's last ping, or null if not on the stale-check list. */
export async function lastActiveAt(businessId: string, riderId: string): Promise<number | null> {
  const score = await getRedis().zscore(ACTIVE_KEY, activeMember(businessId, riderId));
  return score === null ? null : Number(score);
}

export interface NearbyRider {
  riderId: string;
  /** Straight-line km from the search point. */
  km: number;
}

/** On-duty riders of a business within `radiusKm` of a point, nearest first (GEOSEARCH). */
export async function findRidersNear(
  businessId: string,
  lat: number,
  lng: number,
  radiusKm: number,
): Promise<NearbyRider[]> {
  const rows = (await getRedis().geosearch(
    geoKey(businessId),
    'FROMLONLAT',
    lng,
    lat,
    'BYRADIUS',
    radiusKm,
    'km',
    'ASC',
    'WITHDIST',
  )) as [string, string][];
  return rows.map(([riderId, km]) => ({ riderId, km: Number(km) }));
}

/** ms of the last ping of each rider (null if none), in the same order. */
export async function lastActiveMany(
  businessId: string,
  riderIds: string[],
): Promise<(number | null)[]> {
  if (riderIds.length === 0) return [];
  const scores = await getRedis().zmscore(
    ACTIVE_KEY,
    ...riderIds.map((id) => activeMember(businessId, id)),
  );
  return scores.map((s) => (s === null ? null : Number(s)));
}

// ---------- deliveries: the rider's orders that are OUT_FOR_DELIVERY ----------
//
//   rider:<riderId>:deliveries   hash: orderId → "lat,lng" of the customer ("" if no pin)
//
// Read on every ping to update tracking pages, so pings need no MongoDB query.

export const deliveriesKey = (riderId: string): string => `rider:${riderId}:deliveries`;

export interface Delivery {
  orderId: string;
  destination: { lat: number; lng: number } | null;
}

function parseDestination(value: string): Delivery['destination'] {
  const [lat, lng] = value.split(',').map(Number);
  return lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
}

export async function addDelivery(riderId: string, delivery: Delivery): Promise<void> {
  const value = delivery.destination
    ? `${delivery.destination.lat},${delivery.destination.lng}`
    : '';
  await getRedis()
    .multi()
    .hset(deliveriesKey(riderId), delivery.orderId, value)
    .expire(deliveriesKey(riderId), LIVE_TTL_SECONDS)
    .exec();
}

export async function removeDelivery(riderId: string, orderId: string): Promise<void> {
  await getRedis().hdel(deliveriesKey(riderId), orderId);
}

export async function readDeliveries(riderId: string): Promise<Delivery[]> {
  const hash = await getRedis().hgetall(deliveriesKey(riderId));
  return Object.entries(hash).map(([orderId, value]) => ({
    orderId,
    destination: parseDestination(value),
  }));
}

/** Replaces the whole list, e.g. when rebuilding from MongoDB. */
export async function setDeliveries(riderId: string, deliveries: Delivery[]): Promise<void> {
  await getRedis().del(deliveriesKey(riderId));
  for (const d of deliveries) await addDelivery(riderId, d);
}
