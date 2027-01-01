import { z } from 'zod';
import type { OrderStatus, RiderStatus } from './types';

/** Socket.io event names, used by the API, the web dashboard and the rider app. */
export const SOCKET_EVENTS = {
  /** Rider → API: one LocationPing (or an array of them). Acked with a LocationIngestResult. */
  RIDER_LOCATION: 'rider:location',
  /** API → rider: the rider's own status changed (duty start/stop, marked offline when stale). */
  RIDER_STATUS: 'rider:status',
  /** API → owners/dispatchers of a business: a RiderLiveUpdate. */
  BUSINESS_RIDER_UPDATE: 'business:rider-update',
  /** API → owners/dispatchers of a business: an order changed (a BusinessOrderUpdate). */
  BUSINESS_ORDER_UPDATE: 'business:order-update',
  /** API → owners/dispatchers: a rider's route was recomputed ({ riderId }). */
  BUSINESS_ROUTE_UPDATE: 'business:route-update',
  /** API → rider: your route was recomputed; fetch GET /me/route. */
  RIDER_ROUTE: 'rider:route',
} as const;

/** Enough for the dashboard to know which order to reload. */
export interface BusinessOrderUpdate {
  orderId: string;
  orderNo: string;
  status: OrderStatus;
  /** True only when a customer just placed this order, so the dashboard can announce it. */
  placedByCustomer?: boolean;
}

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

/** Socket.io rooms. */
export const businessRoom = (businessId: string): string => `business:${businessId}`;
export const riderRoom = (riderId: string): string => `rider:${riderId}`;

/** Pings with an accuracy radius worse than this (metres) are ignored. */
export const MAX_PING_ACCURACY_M = 100;
/** A ping implying faster travel than this since the last saved one is ignored as a GPS jump. */
export const MAX_RIDER_SPEED_KMH = 150;

/**
 * One GPS reading from a rider's phone. lat/lng here (not GeoJSON) because that is what phones
 * give; the API stores it as a GeoJSON point [lng, lat].
 */
export const locationPingSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Metres per second, as the phone reports it. Null when the phone does not know. */
  speed: z.number().min(0).nullable().optional(),
  /** Degrees from north, 0–360. */
  heading: z.number().min(0).max(360).nullable().optional(),
  /** Battery percentage, 0–100. */
  battery: z.number().min(0).max(100).nullable().optional(),
  /** Accuracy radius in metres. */
  accuracy: z.number().min(0).nullable().optional(),
  /** When the phone took the reading (ISO 8601). */
  recordedAt: z.string().datetime({ offset: true }),
});
export type LocationPing = z.infer<typeof locationPingSchema>;

/** POST /me/locations: a batch, e.g. pings saved while the phone had no internet. */
export const locationBatchSchema = z.object({
  pings: z.array(locationPingSchema).min(1).max(500),
});
export type LocationBatchInput = z.infer<typeof locationBatchSchema>;

export const PING_IGNORE_REASONS = [
  'invalid',
  'off_duty',
  'inaccurate',
  'jump',
  'stale',
  'future',
] as const;
export type PingIgnoreReason = (typeof PING_IGNORE_REASONS)[number];

export interface LocationIngestResult {
  accepted: number;
  ignored: number;
  reasons: Partial<Record<PingIgnoreReason, number>>;
}

/** business:rider-update payload. lat/lng are null until the rider has sent a location. */
export interface RiderLiveUpdate {
  riderId: string;
  name: string;
  status: RiderStatus;
  lat: number | null;
  lng: number | null;
  /** Metres per second. */
  speed: number | null;
  battery: number | null;
  recordedAt: string | null;
}

/** GET /riders/live item: the live update plus what the map popup needs. */
export interface RiderLive extends RiderLiveUpdate {
  phone: string | null;
  vehicle: string | null;
  activeOrders: number;
  maxOrders: number;
}
