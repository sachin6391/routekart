import { Redis } from 'ioredis';
import { logger } from '../lib/logger';

let client: Redis | undefined;
let redisUrl: string | undefined;

function logErrorsOnce(connection: Redis, name: string): void {
  let lastError = '';
  connection.on('ready', () => {
    lastError = '';
    logger.info(`[redis:${name}] connected`);
  });
  // ioredis retries forever; log each distinct error once instead of on every retry.
  connection.on('error', (err: Error) => {
    if (err.message === lastError) return;
    lastError = err.message;
    logger.error(`[redis:${name}] error: ${err.message} (retrying in the background)`);
  });
}

// A rediss:// URL (Upstash) turns on TLS automatically in ioredis.
// maxRetriesPerRequest: null is required by BullMQ.
export function connectRedis(url: string): Redis {
  redisUrl = url;
  client = new Redis(url, { maxRetriesPerRequest: null });
  logErrorsOnce(client, 'main');
  return client;
}

/**
 * A separate connection, for things that need their own: Socket.io pub/sub and BullMQ
 * (a subscribed or blocked connection cannot run other commands).
 */
export function createRedisConnection(name: string): Redis {
  if (!redisUrl) throw new Error('connectRedis() must run first');
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  logErrorsOnce(connection, name);
  return connection;
}

/** The shared command connection used by services. */
export function getRedis(): Redis {
  if (!client) throw new Error('Redis is not connected');
  return client;
}

/** Tests only: use an in-memory Redis (ioredis-mock). */
export function setRedisClient(mock: Redis): void {
  client = mock;
}

export function getRedisStatus(): string {
  return client?.status ?? 'not-initialized';
}

export async function disconnectRedis(): Promise<void> {
  await client?.quit();
}
