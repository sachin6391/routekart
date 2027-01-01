import { TRACK_EVENTS, TRACK_NAMESPACE, trackRoom } from '@routekart/shared';
import type { Server, Socket } from 'socket.io';
import { logger } from '../lib/logger';
import {
  buildPublicTracking,
  findOrderByToken,
  isTrackingClosed,
} from '../services/tracking.service';

/**
 * Namespace /track: the customer's tracking page, no login. The handshake sends
 * `auth: { token: <tracking token> }`; the socket joins track:<orderId> and gets the current
 * snapshot right away. A bad token gets connect_error "not_found". Once the order is final the
 * page gets the snapshot and is disconnected: nothing more will change.
 */

function handshakeError(code: string): Error {
  return Object.assign(new Error(code), { data: { code } });
}

function readToken(socket: Socket): string {
  const token: unknown = (socket.handshake.auth as Record<string, unknown> | undefined)?.token;
  return typeof token === 'string' ? token : '';
}

async function onConnection(socket: Socket): Promise<void> {
  try {
    const order = await findOrderByToken(readToken(socket));
    if (!order) {
      socket.disconnect(true);
      return;
    }
    socket.emit(TRACK_EVENTS.STATUS, await buildPublicTracking(order));
    if (isTrackingClosed(order)) socket.disconnect();
    else await socket.join(trackRoom(order.id as string));
  } catch (err) {
    logger.error({ err }, '[socket:/track] connection failed');
    socket.disconnect(true);
  }
}

export function attachTrackNamespace(io: Server): void {
  const nsp = io.of(TRACK_NAMESPACE);
  nsp.use((socket, next) => {
    findOrderByToken(readToken(socket))
      .then((order) => next(order ? undefined : handshakeError('not_found')))
      .catch((err: unknown) => {
        logger.error({ err }, '[socket:/track] handshake failed');
        next(handshakeError('server_error'));
      });
  });
  nsp.on('connection', (socket) => void onConnection(socket));
}
