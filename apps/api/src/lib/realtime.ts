import {
  businessRoom,
  riderRoom,
  SOCKET_EVENTS,
  TRACK_EVENTS,
  TRACK_NAMESPACE,
  trackRoom,
  type BusinessOrderUpdate,
  type PublicTracking,
  type RiderLiveUpdate,
  type RiderStatus,
  type TrackLocationUpdate,
} from '@routekart/shared';
import type { Server } from 'socket.io';

/**
 * Services emit through here, so they do not depend on Socket.io being attached
 * (it is not in unit tests). With the Redis adapter, emits reach every API instance.
 */
let io: Server | null = null;

export function setRealtimeServer(server: Server | null): void {
  io = server;
}

export function emitRiderUpdate(businessId: string, update: RiderLiveUpdate): void {
  io?.to(businessRoom(businessId)).emit(SOCKET_EVENTS.BUSINESS_RIDER_UPDATE, update);
}

export function emitOrderUpdate(businessId: string, update: BusinessOrderUpdate): void {
  io?.to(businessRoom(businessId)).emit(SOCKET_EVENTS.BUSINESS_ORDER_UPDATE, update);
}

/** A rider's route was recomputed: the rider app and the dashboard map reload it. */
export function emitRiderRoute(businessId: string, riderId: string): void {
  io?.to(riderRoom(riderId)).emit(SOCKET_EVENTS.RIDER_ROUTE, { riderId });
  io?.to(businessRoom(businessId)).emit(SOCKET_EVENTS.BUSINESS_ROUTE_UPDATE, { riderId });
}

export function emitRiderStatus(riderId: string, status: RiderStatus): void {
  io?.to(riderRoom(riderId)).emit(SOCKET_EVENTS.RIDER_STATUS, { status });
}

// ---------- public tracking pages (namespace /track, no login) ----------

export function emitTrackLocation(orderId: string, update: TrackLocationUpdate): void {
  io?.of(TRACK_NAMESPACE).to(trackRoom(orderId)).emit(TRACK_EVENTS.LOCATION, update);
}

export function emitTrackStatus(orderId: string, snapshot: PublicTracking): void {
  io?.of(TRACK_NAMESPACE).to(trackRoom(orderId)).emit(TRACK_EVENTS.STATUS, snapshot);
}

/** After the final status: nothing more will happen, so disconnect the tracking pages. */
export function closeTrackRoom(orderId: string): void {
  io?.of(TRACK_NAMESPACE).in(trackRoom(orderId)).disconnectSockets(); // not close=true, so the final status packet is delivered first
}
