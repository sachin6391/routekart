import { Queue, Worker } from 'bullmq';
import { createRedisConnection } from '../config/redis';
import { logger } from '../lib/logger';
import { addWithoutBlocking } from '../lib/queue';
import {
  AUTO_ASSIGN_ATTEMPTS,
  AUTO_ASSIGN_RETRY_MS,
  runAutoAssignAttempt,
} from '../services/assignment.service';
import { setAutoAssignQueue, type AutoAssignJob } from '../services/auto-assign-queue';

const QUEUE = 'auto-assign';

class NoRiderYet extends Error {
  constructor() {
    super('No rider free near the shop yet');
    this.name = 'NoRiderYet';
  }
}

export interface AutoAssignJobHandle {
  close: () => Promise<void>;
}

/**
 * Auto mode: assigns a new order to the best rider right away. If no rider is free, BullMQ
 * retries every 2 minutes (6 tries in all, about 10 minutes); after the last one the order is
 * flagged needsManualAssign. One job per order (the job id is the order id).
 */
export async function startAutoAssignJob(): Promise<AutoAssignJobHandle> {
  const connection = createRedisConnection('auto-assign-queue');
  const queue = new Queue<AutoAssignJob>(QUEUE, { connection });
  setAutoAssignQueue((job) =>
    addWithoutBlocking(connection, `auto-assign of order ${job.orderId}`, () =>
      queue.add('assign', job, {
        jobId: `order-${job.orderId}`,
        attempts: AUTO_ASSIGN_ATTEMPTS,
        backoff: { type: 'fixed', delay: AUTO_ASSIGN_RETRY_MS },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60 },
      }),
    ),
  );

  const worker = new Worker<AutoAssignJob>(
    QUEUE,
    async (job) => {
      const result = await runAutoAssignAttempt(job.data, job.attemptsMade + 1);
      if (result === 'retry') throw new NoRiderYet();
      return result;
    },
    { connection: createRedisConnection('auto-assign-worker'), drainDelay: 30 },
  );
  worker.on('failed', (job, err) => {
    if (err instanceof NoRiderYet || err.name === 'NoRiderYet') return; // expected; it retries
    logger.error(`[auto-assign] order ${job?.data.orderId ?? '?'} failed: ${err.message}`);
  });

  return {
    close: async () => {
      setAutoAssignQueue(null);
      await worker.close();
      await queue.close();
    },
  };
}
