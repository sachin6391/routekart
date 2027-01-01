import { Queue, Worker } from 'bullmq';
import { createRedisConnection } from '../config/redis';
import { logger } from '../lib/logger';
import { markStaleRidersOffline } from '../services/stale-riders.service';

const QUEUE = 'maintenance';
const JOB = 'stale-riders';
const EVERY_MS = 60_000;

export interface StaleRidersJob {
  close: () => Promise<void>;
}

/**
 * Every 60 s, marks riders with no ping for 2 minutes as offline. A job scheduler (BullMQ's
 * repeatable job) means only one API instance runs each tick, however many are running.
 */
export async function startStaleRidersJob(): Promise<StaleRidersJob> {
  const queue = new Queue(QUEUE, { connection: createRedisConnection('bullmq-queue') });
  await queue.upsertJobScheduler(
    JOB,
    { every: EVERY_MS },
    { name: JOB, opts: { removeOnComplete: 10, removeOnFail: 50 } },
  );

  const worker = new Worker(
    QUEUE,
    async (job) => {
      if (job.name === JOB) return markStaleRidersOffline();
      return undefined;
    },
    // A long drainDelay keeps an idle worker from polling Redis often (Upstash bills per command).
    { connection: createRedisConnection('bullmq-worker'), drainDelay: 30 },
  );
  worker.on('failed', (job, err) => logger.error({ err }, `[jobs] ${job?.name ?? 'job'} failed`));

  return {
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
