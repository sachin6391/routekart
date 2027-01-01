import { SOCKET_EVENTS, type LocationIngestResult, type LocationPing } from '@routekart/shared';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { refreshAccessToken } from '../api-client';
import { API_URL } from '../env';
import { getAccessToken } from '../token-store';

/**
 * Socket.io, used only while the app is on screen. In the background Android pauses or kills
 * sockets without telling us, so the background task sends pings over HTTP instead.
 */
const ACK_TIMEOUT_MS = 5000;
const MAX_AUTH_RETRIES = 3;

let socket: Socket | null = null;
let wanted = false;
let authRetries = 0;

type Listener = (payload: unknown) => void;
/** Screen listeners, kept here so they survive the socket being made again. */
const listeners = new Map<string, Set<Listener>>();

async function reconnectWithFreshToken(): Promise<void> {
  if (!socket || !wanted || authRetries >= MAX_AUTH_RETRIES) return;
  authRetries += 1;
  const token = await refreshAccessToken().catch(() => null);
  if (token && wanted) socket.connect();
}

function create(url: string): Socket {
  const s = io(url, {
    autoConnect: false,
    transports: ['websocket'],
    auth: (cb) => cb({ token: getAccessToken() }),
  });
  s.on('connect', () => {
    authRetries = 0;
  });
  s.onAny((event: string, payload: unknown) => {
    listeners.get(event)?.forEach((fn) => fn(payload));
  });
  s.on('connect_error', (err) => {
    if (err.message === 'unauthorized') void reconnectWithFreshToken();
  });
  // The API ends the socket when the access token expires.
  s.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') void reconnectWithFreshToken();
  });
  return s;
}

export function connectRiderSocket(): void {
  if (!API_URL) return;
  wanted = true;
  socket ??= create(API_URL);
  if (!socket.connected && !socket.active) socket.connect();
}

export function disconnectRiderSocket(): void {
  wanted = false;
  socket?.disconnect();
}

/**
 * Listen to an event from the API (e.g. SOCKET_EVENTS.RIDER_ROUTE). Works whether or not the
 * socket exists yet; it only fires while the rider is on duty (that is when the socket is on).
 * Returns the function that stops listening.
 */
export function onRiderSocketEvent(event: string, fn: Listener): () => void {
  let set = listeners.get(event);
  if (!set) {
    set = new Set();
    listeners.set(event, set);
  }
  set.add(fn);
  return () => {
    listeners.get(event)?.delete(fn);
  };
}

/** True when pings may go over the socket: app on screen and socket connected. */
export function canUseSocket(): boolean {
  return AppState.currentState === 'active' && socket?.connected === true;
}

export async function emitPings(pings: LocationPing[]): Promise<LocationIngestResult> {
  if (!socket) throw new Error('Socket not connected');
  const ack = (await socket
    .timeout(ACK_TIMEOUT_MS)
    .emitWithAck(SOCKET_EVENTS.RIDER_LOCATION, pings)) as
    LocationIngestResult | { error: { message: string } };
  if ('error' in ack) throw new Error(ack.error.message);
  return ack;
}
