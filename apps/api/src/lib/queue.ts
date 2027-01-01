import type { Redis } from 'ioredis';
import { logger } from './logger';

/** How long a request waits for BullMQ to accept a job while Redis looks healthy. */
const ADD_TIMEOUT_MS = 2_000;

/**
 * Adds a BullMQ job without ever blocking the request. BullMQ waits for Redis forever, so while
 * Redis is down the job stays pending in this process and is added when Redis is back (it is
 * lost if the API restarts first). `label` must not contain job data: it is logged.
 */
export async function addWithoutBlocking(
  connection: Pick<Redis, 'status'>,
  label: string,
  add: () => Promise<unknown>,
  timeoutMs = ADD_TIMEOUT_MS,
): Promise<void> {
  const added = add().then(
    () => true,
    (err: unknown) => {
      logger.error({ err }, `[queue] could not add ${label}`);
      return true;
    },
  );
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), connection.status === 'ready' ? timeoutMs : 0);
  });
  const settled = await Promise.race([added, timeout]);
  clearTimeout(timer);
  if (!settled) logger.warn(`[queue] Redis is not answering; ${label} waits until it is back`);
}
