import {
  locationPingSchema,
  MAX_PING_ACCURACY_M,
  MAX_RIDER_SPEED_KMH,
  type LocationIngestResult,
  type LocationPing,
  type PingIgnoreReason,
} from '@routekart/shared';
import { speedKmh } from '../lib/geo';
import { emitRiderUpdate, emitTrackLocation } from '../lib/realtime';
import { LocationPingModel, RiderModel } from '../models';
import { estimateEta } from './eta.service';
import * as liveStore from './live-store';
import type { LiveLocation, LiveState } from './live-store';
import { loadLiveState, toLiveUpdate } from './rider-live.service';

/** History and rider.lastLocation are written at most this often per rider. */
export const PERSIST_EVERY_MS = 30_000;
/** Pings dated further in the future than this (phone clock wrong) are ignored. */
const MAX_CLOCK_SKEW_MS = 2 * 60_000;

export interface RiderRef {
  businessId: string;
  riderId: string;
}

interface AcceptedPing {
  ping: LocationPing;
  at: number;
  /** m/s: the phone's value, or computed from the previous point when the phone gave none. */
  speed: number | null;
}

class Tally {
  accepted = 0;
  ignored = 0;
  reasons: Partial<Record<PingIgnoreReason, number>> = {};

  ignore(reason: PingIgnoreReason, count = 1): void {
    this.ignored += count;
    this.reasons[reason] = (this.reasons[reason] ?? 0) + count;
  }

  result(): LocationIngestResult {
    return { accepted: this.accepted, ignored: this.ignored, reasons: this.reasons };
  }
}

function parsePings(raw: unknown[], tally: Tally): (LocationPing & { at: number })[] {
  const valid: (LocationPing & { at: number })[] = [];
  for (const item of raw) {
    const parsed = locationPingSchema.safeParse(item);
    if (parsed.success) valid.push({ ...parsed.data, at: Date.parse(parsed.data.recordedAt) });
    else tally.ignore('invalid');
  }
  return valid.sort((a, b) => a.at - b.at);
}

interface LastPoint {
  lat: number;
  lng: number;
  at: number;
}

function lastPointOf(state: LiveState): LastPoint | null {
  if (state.lat === undefined || state.lng === undefined || !state.recordedAt) return null;
  return { lat: state.lat, lng: state.lng, at: Date.parse(state.recordedAt) };
}

/** Why a ping should be ignored, compared with the last saved point; null to accept it. */
function rejectReason(
  ping: LocationPing & { at: number },
  last: LastPoint | null,
  now: number,
): PingIgnoreReason | null {
  if (ping.accuracy != null && ping.accuracy > MAX_PING_ACCURACY_M) return 'inaccurate';
  if (ping.at > now + MAX_CLOCK_SKEW_MS) return 'future';
  if (!last) return null;
  if (ping.at <= last.at) return 'stale';
  if (speedKmh(last, ping, (ping.at - last.at) / 1000) > MAX_RIDER_SPEED_KMH) return 'jump';
  return null;
}

/** Splits valid pings into accepted ones, ignoring inaccurate, out-of-order and jumping ones. */
function filterPings(
  pings: (LocationPing & { at: number })[],
  state: LiveState,
  tally: Tally,
  now: number,
): AcceptedPing[] {
  const accepted: AcceptedPing[] = [];
  let last = lastPointOf(state);
  for (const ping of pings) {
    const reason = rejectReason(ping, last, now);
    if (reason) {
      tally.ignore(reason);
      continue;
    }
    const computed = last ? speedKmh(last, ping, (ping.at - last.at) / 1000) / 3.6 : null;
    accepted.push({ ping, at: ping.at, speed: ping.speed ?? computed });
    last = { lat: ping.lat, lng: ping.lng, at: ping.at };
  }
  return accepted;
}

/** Pings to keep in history: the first one at least 30 s after the previous history write, and so on. */
function pickHistory(accepted: AcceptedPing[], lastHistoryAt: number | undefined): AcceptedPing[] {
  const picked: AcceptedPing[] = [];
  let lastAt = lastHistoryAt ?? -Infinity;
  for (const p of accepted) {
    if (p.at - lastAt >= PERSIST_EVERY_MS) {
      picked.push(p);
      lastAt = p.at;
    }
  }
  return picked;
}

async function writeHistory(ref: RiderRef, pings: AcceptedPing[]): Promise<void> {
  if (pings.length === 0) return;
  await LocationPingModel.insertMany(
    pings.map(({ ping, at, speed }) => ({
      recordedAt: new Date(at),
      meta: { riderId: ref.riderId, businessId: ref.businessId },
      location: { type: 'Point', coordinates: [ping.lng, ping.lat] },
      speed: speed ?? undefined,
      heading: ping.heading ?? undefined,
      battery: ping.battery ?? undefined,
      accuracy: ping.accuracy ?? undefined,
    })),
  );
}

async function writeRiderLastLocation(ref: RiderRef, latest: AcceptedPing): Promise<void> {
  await RiderModel.updateOne(
    { _id: ref.riderId, businessId: ref.businessId },
    {
      lastLocation: { type: 'Point', coordinates: [latest.ping.lng, latest.ping.lat] },
      lastSeenAt: new Date(latest.at),
    },
  );
}

async function persist(
  ref: RiderRef,
  state: LiveState,
  accepted: AcceptedPing[],
): Promise<LiveState> {
  const latest = accepted[accepted.length - 1];
  if (!latest) return state;

  const history = pickHistory(accepted, state.historyAt);
  const writeDb = state.dbAt === undefined || latest.at - state.dbAt >= PERSIST_EVERY_MS;
  const loc: LiveLocation = {
    lat: latest.ping.lat,
    lng: latest.ping.lng,
    speed: latest.speed,
    battery: latest.ping.battery ?? null,
    recordedAt: new Date(latest.at).toISOString(),
    historyAt: history[history.length - 1]?.at ?? state.historyAt,
    dbAt: writeDb ? latest.at : state.dbAt,
  };

  // Redis first, so a duplicate ping arriving meanwhile sees the new historyAt/dbAt.
  await liveStore.saveLocation(ref.businessId, ref.riderId, loc);
  await Promise.all([
    writeHistory(ref, history),
    writeDb ? writeRiderLastLocation(ref, latest) : null,
  ]);
  return { ...state, ...loc };
}

/**
 * Takes pings from a rider (one from the socket, or a batch from POST /me/locations):
 * validates them, drops bad ones, saves the latest in Redis, indexes it for nearest-rider
 * search, tells the dashboard, and writes history at most every 30 s.
 */
export async function ingestPings(
  ref: RiderRef,
  raw: unknown[],
  now = Date.now(),
): Promise<LocationIngestResult> {
  const tally = new Tally();
  const pings = parsePings(raw, tally);
  if (pings.length === 0) return tally.result();

  const state = await loadLiveState(ref.businessId, ref.riderId);
  if (!state || state.status === 'offline') {
    tally.ignore('off_duty', pings.length);
    return tally.result();
  }

  const accepted = filterPings(pings, state, tally, now);
  tally.accepted = accepted.length;
  if (accepted.length === 0) return tally.result();

  const updated = await persist(ref, state, accepted);
  emitRiderUpdate(ref.businessId, toLiveUpdate(ref.riderId, updated));
  await emitToTrackingPages(ref.riderId, updated);
  return tally.result();
}

/**
 * Moves the rider on the tracking page of each order they are out delivering. The order list
 * comes from Redis (kept by order-effects.service), so a ping costs no MongoDB query.
 */
async function emitToTrackingPages(riderId: string, state: LiveState): Promise<void> {
  if (state.lat === undefined || state.lng === undefined || !state.recordedAt) return;
  const here = { lat: state.lat, lng: state.lng };
  for (const { orderId, destination } of await liveStore.readDeliveries(riderId)) {
    emitTrackLocation(orderId, {
      ...here,
      recordedAt: state.recordedAt,
      eta: destination ? estimateEta(here, destination) : null,
    });
  }
}
