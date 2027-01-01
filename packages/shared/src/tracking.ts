import { z } from 'zod';
import type { OrderStatus } from './types';

/**
 * Public order tracking: the customer's link /track/<token>.
 * Everything here is safe to show to anyone who has the link.
 */

/** 16 random bytes in base64url: always 22 characters. */
export const trackingTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** Socket.io namespace for tracking pages (no login; the token is the key). */
export const TRACK_NAMESPACE = '/track';
export const trackRoom = (orderId: string): string => `track:${orderId}`;

export const TRACK_EVENTS = {
  /** API → page: the rider moved (only while OUT_FOR_DELIVERY). A TrackLocationUpdate. */
  LOCATION: 'track:location',
  /** API → page: the order changed. A full PublicTracking. */
  STATUS: 'track:status',
} as const;

export interface TrackingEta {
  /** Road distance estimate, 1 decimal. */
  distanceKm: number;
  etaMinutes: number;
}

export interface TrackingPoint {
  lat: number;
  lng: number;
}

export interface TrackingStep {
  status: OrderStatus;
  at: string;
}

export interface PublicTracking {
  orderNo: string;
  status: OrderStatus;
  business: { name: string; phone: string };
  /** Status changes with times. No user ids, no notes. */
  history: TrackingStep[];
  /** First name only. Null until a rider is assigned. */
  rider: { firstName: string } | null;
  /** Only while OUT_FOR_DELIVERY, and only once the rider has sent a location. */
  riderLocation: (TrackingPoint & { recordedAt: string }) | null;
  /** The delivery point, for the map. Null if the shop saved no pin. */
  destination: TrackingPoint | null;
  /** Only when both points are known and the order is OUT_FOR_DELIVERY. */
  eta: TrackingEta | null;
}

export interface TrackLocationUpdate extends TrackingPoint {
  recordedAt: string;
  eta: TrackingEta | null;
}
