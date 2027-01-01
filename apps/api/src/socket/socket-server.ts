import { createAdapter } from '@socket.io/redis-adapter';
import { businessRoom, riderRoom, SOCKET_EVENTS } from '@routekart/shared';
import type { Redis } from 'ioredis';
import jwt from 'jsonwebtoken';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';
import { setRealtimeServer } from '../lib/realtime';
import { verifyAccessToken, type AuthContext } from '../middlewares/authenticate';
import { ingestPings } from '../services/location.service';
import { findRiderForUser } from '../services/rider.service';
import { attachTrackNamespace } from './track-namespace';

interface SocketData {
  auth: AuthContext;
  /** Set for riders only. */
  riderId?: string;
}

type AppSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;
type Ack = (response: unknown) => void;

const MAX_PINGS_PER_EVENT = 500;

/** Error for the client's connect_error: `err.message` is the code, `err.data.message` the reason. */
function handshakeError(code: string, message: string): Error {
  return Object.assign(new Error(code), { data: { code, message } });
}

function readToken(socket: AppSocket): string | null {
  const token: unknown = (socket.handshake.auth as Record<string, unknown> | undefined)?.token;
  return typeof token === 'string' && token ? token : null;
}

/** Disconnects the socket when its access token expires; the client reconnects with a new one. */
function scheduleExpiry(socket: AppSocket, token: string): void {
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp;
  if (!exp) return;
  const timer = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
  socket.on('disconnect', () => clearTimeout(timer));
}

async function authenticateSocket(socket: AppSocket, next: (err?: Error) => void): Promise<void> {
  const token = readToken(socket);
  if (!token) return next(handshakeError('unauthorized', 'Missing access token'));
  try {
    const auth = verifyAccessToken(token);
    socket.data.auth = auth;
    if (auth.role === 'rider') {
      const rider = await findRiderForUser(auth.businessId, auth.userId);
      socket.data.riderId = rider.id as string;
    }
    scheduleExpiry(socket, token);
    next();
  } catch (err) {
    if (err instanceof AppError) return next(handshakeError('unauthorized', err.message));
    logger.error({ err }, '[socket] handshake failed');
    next(handshakeError('server_error', 'Could not connect'));
  }
}

function toPingList(payload: unknown): unknown[] {
  const list = Array.isArray(payload) ? payload : [payload];
  return list.slice(0, MAX_PINGS_PER_EVENT);
}

function handleRiderLocation(socket: AppSocket, riderId: string) {
  return async (payload: unknown, ack?: unknown): Promise<void> => {
    const reply: Ack = typeof ack === 'function' ? (ack as Ack) : () => undefined;
    try {
      const result = await ingestPings(
        { businessId: socket.data.auth.businessId, riderId },
        toPingList(payload),
      );
      reply(result);
    } catch (err) {
      logger.error({ err }, '[socket] rider:location failed');
      reply({ error: { code: 'SERVER_ERROR', message: 'Could not save the location' } });
    }
  };
}

function onConnection(socket: AppSocket): void {
  const { auth, riderId } = socket.data;
  if (riderId) {
    void socket.join(riderRoom(riderId));
    socket.on(SOCKET_EVENTS.RIDER_LOCATION, handleRiderLocation(socket, riderId));
  } else {
    // Owners and dispatchers watch their own business only.
    void socket.join(businessRoom(auth.businessId));
  }
}

export interface SocketServerOptions {
  /** Two Redis connections for the adapter, so events reach every API instance. */
  redis?: { pub: Redis; sub: Redis };
}

export function attachSocketServer(
  httpServer: HttpServer,
  options: SocketServerOptions = {},
): Server {
  const io = new Server<
    Record<string, never>,
    Record<string, never>,
    Record<string, never>,
    SocketData
  >(httpServer, { cors: { origin: env.WEB_ORIGIN }, serveClient: false });
  if (options.redis) io.adapter(createAdapter(options.redis.pub, options.redis.sub));
  io.use((socket, next) => void authenticateSocket(socket, next));
  io.on('connection', onConnection);
  attachTrackNamespace(io as unknown as Server);
  setRealtimeServer(io as unknown as Server);
  return io as unknown as Server;
}
