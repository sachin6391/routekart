import { Queue, Worker } from 'bullmq';
import { createRedisConnection } from '../config/redis';
import { logger } from '../lib/logger';
import { addWithoutBlocking } from '../lib/queue';
import {
  sendNotification,
  setNotificationQueue,
  type NotificationJob,
} from '../services/notification.service';

const QUEUE = 'notifications';

export interface NotificationsJob {
  close: () => Promise<void>;
}

/**
 * Sends customer notifications in the background: 3 attempts with exponential backoff
 * (5 s, 10 s). Job data holds the plain OTP, so jobs are deleted as soon as they finish, and
 * failed ones after a day.
 */
export async function startNotificationsJob(): Promise<NotificationsJob> {
  const connection = createRedisConnection('notify-queue');
  const queue = new Queue<NotificationJob>(QUEUE, { connection });
  setNotificationQueue((job) =>
    addWithoutBlocking(connection, `${job.kind} SMS for ${job.orderNo}`, () =>
      queue.add(job.kind, job, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60 },
      }),
    ),
  );

  const worker = new Worker<NotificationJob>(QUEUE, (job) => sendNotification(job.data), {
    connection: createRedisConnection('notify-worker'),
    drainDelay: 30,
  });
  // Log the order number only, never the job data (it has the OTP).
  worker.on('failed', (job, err) =>
    logger.error(
      `[notify] ${job?.data.orderNo ?? 'job'} attempt ${job?.attemptsMade ?? '?'} failed: ${err.message}`,
    ),
  );

  return {
    close: async () => {
      setNotificationQueue(null);
      await worker.close();
      await queue.close();
    },
  };
}
