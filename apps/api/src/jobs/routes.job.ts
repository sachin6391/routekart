import { Queue, Worker } from 'bullmq';
import { createRedisConnection } from '../config/redis';
import { logger } from '../lib/logger';
import { addWithoutBlocking } from '../lib/queue';
import { computeRoute, setRouteQueue } from '../services/route.service';

const QUEUE = 'routes';
/** Route recomputes wait this long after the last change of a rider's orders. */
export const ROUTE_DEBOUNCE_MS = 30_000;

interface RouteJob {
  businessId: string;
  riderId: string;
}

export interface RoutesJobHandle {
  close: () => Promise<void>;
}

/**
 * Debounced route recompute: BullMQ's deduplication in debounce mode keeps one delayed job per
 * rider and pushes it back 30 s on every new change, so a burst of changes costs one compute.
 */
export async function startRoutesJob(): Promise<RoutesJobHandle> {
  const connection = createRedisConnection('routes-queue');
  const queue = new Queue<RouteJob>(QUEUE, { connection });
  setRouteQueue((businessId, riderId) =>
    addWithoutBlocking(connection, `route recompute for rider ${riderId}`, () =>
      queue.add(
        'recompute',
        { businessId, riderId },
        {
          delay: ROUTE_DEBOUNCE_MS,
          deduplication: {
            id: `route-${riderId}`,
            ttl: ROUTE_DEBOUNCE_MS,
            extend: true,
            replace: true,
          },
          removeOnComplete: true,
          removeOnFail: true,
        },
      ),
    ),
  );

  const worker = new Worker<RouteJob>(
    QUEUE,
    async (job) => {
      await computeRoute(job.data.businessId, job.data.riderId);
    },
    { connection: createRedisConnection('routes-worker'), drainDelay: 30 },
  );
  worker.on('failed', (job, err) =>
    logger.error(`[route] recompute for rider ${job?.data.riderId ?? '?'} failed: ${err.message}`),
  );

  return {
    close: async () => {
      setRouteQueue(null);
      await worker.close();
      await queue.close();
    },
  };
}
