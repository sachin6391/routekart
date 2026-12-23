import { Redis } from 'ioredis';
import { logger } from '../lib/logger';

let client: Redis | undefined;

// A rediss:// URL (Upstash) turns on TLS automatically in ioredis.
// maxRetriesPerRequest: null is required by BullMQ, which will share this setup later.
export function connectRedis(url: string): Redis {
  client = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: false });
  let lastError = '';
  client.on('ready', () => {
    lastError = '';
    logger.info('[redis] connected');
  });
  // ioredis retries forever; log each distinct error once instead of on every retry.
  client.on('error', (err: Error) => {
    if (err.message === lastError) return;
    lastError = err.message;
    logger.error(`[redis] error: ${err.message} (retrying in the background)`);
  });
  return client;
}

export function getRedisStatus(): string {
  return client?.status ?? 'not-initialized';
}

export async function disconnectRedis(): Promise<void> {
  await client?.quit();
}
