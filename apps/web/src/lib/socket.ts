'use client';

import { io, type Socket } from 'socket.io-client';
import { API_URL } from './env';
import { getAccessToken, notifySessionExpired, refreshAccessToken } from './session';

/**
 * One Socket.io connection for the whole tab, opened while some screen needs it
 * (acquireSocket / releaseSocket count the users).
 *
 * Auth: the access token goes in the handshake. The API rejects bad tokens ("unauthorized")
 * and disconnects a socket when its token expires; in both cases we refresh the token and
 * connect again. Socket.io does not retry those two cases by itself.
 */
export type SocketState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

let socket: Socket | null = null;
let users = 0;
let state: SocketState = 'idle';
let everConnected = false;
let authFailures = 0;
const listeners = new Set<() => void>();

const MAX_AUTH_RETRIES = 3;

function setState(next: SocketState): void {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

async function reconnectWithFreshToken(): Promise<void> {
  if (!socket || users === 0) return;
  authFailures += 1;
  if (authFailures > MAX_AUTH_RETRIES) {
    setState('disconnected');
    return;
  }
  setState(everConnected ? 'reconnecting' : 'connecting');
  const token = await refreshAccessToken();
  if (!token) {
    setState('disconnected');
    notifySessionExpired();
    return;
  }
  socket.connect();
}

function createSocket(): Socket {
  const s = io(API_URL, {
    autoConnect: false,
    // WebSocket only: no long-polling, so several API instances need no sticky sessions.
    transports: ['websocket'],
    auth: (cb) => cb({ token: getAccessToken() }),
  });
  s.on('connect', () => {
    everConnected = true;
    authFailures = 0;
    setState('connected');
  });
  s.on('connect_error', (err) => {
    if (err.message === 'unauthorized') void reconnectWithFreshToken();
    else setState(everConnected ? 'reconnecting' : 'connecting'); // Socket.io keeps retrying
  });
  s.on('disconnect', (reason) => {
    if (users === 0) return;
    // The server ends the socket when the access token expires.
    if (reason === 'io server disconnect') void reconnectWithFreshToken();
    else setState('reconnecting');
  });
  return s;
}

export function acquireSocket(): Socket {
  socket ??= createSocket();
  users += 1;
  if (!socket.connected && !socket.active) {
    setState(everConnected ? 'reconnecting' : 'connecting');
    socket.connect();
  }
  return socket;
}

export function releaseSocket(): void {
  users = Math.max(0, users - 1);
  if (users > 0 || !socket) return;
  socket.disconnect();
  everConnected = false;
  setState('idle');
}

/** Manual retry after giving up (state "disconnected"). */
export function retrySocket(): void {
  if (!socket || users === 0) return;
  authFailures = 0;
  setState('connecting');
  socket.connect();
}

export const getSocketState = (): SocketState => state;

export function subscribeSocketState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
