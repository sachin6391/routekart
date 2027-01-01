import { createServer } from 'node:http';
import { env } from './config/env';
import { connectMongo, disconnectMongo } from './config/mongo';
import { connectRedis, createRedisConnection, disconnectRedis } from './config/redis';
import { createApp } from './app';
import { startAutoAssignJob } from './jobs/auto-assign.job';
import { startNotificationsJob, type NotificationsJob } from './jobs/notifications.job';
import { startRoutesJob } from './jobs/routes.job';
import { startStaleRidersJob, type StaleRidersJob } from './jobs/stale-riders.job';
import { logger } from './lib/logger';
import { attachSocketServer } from './socket/socket-server';

async function start(): Promise<void> {
  connectRedis(env.REDIS_URL);
  try {
    await connectMongo(env.MONGODB_URI);
  } catch (err) {
    // Keep the server up so /health can show what is wrong.
    logger.error({ err }, '[mongo] could not connect');
  }

  const httpServer = createServer(createApp());
  const io = attachSocketServer(httpServer, {
    redis: { pub: createRedisConnection('socket-pub'), sub: createRedisConnection('socket-sub') },
  });

  let job: StaleRidersJob | undefined;
  startStaleRidersJob()
    .then((started) => {
      job = started;
    })
    .catch((err: unknown) => logger.error({ err }, '[jobs] could not start the stale-riders job'));

  let notifications: NotificationsJob | undefined;
  startNotificationsJob()
    .then((started) => {
      notifications = started;
    })
    .catch((err: unknown) => logger.error({ err }, '[jobs] could not start the notifications job'));

  const closers: (() => Promise<void>)[] = [];
  for (const [name, start] of [
    ['auto-assign', startAutoAssignJob],
    ['routes', startRoutesJob],
  ] as const) {
    start()
      .then((job) => closers.push(job.close))
      .catch((err: unknown) => logger.error({ err }, `[jobs] could not start the ${name} job`));
  }

  httpServer.listen(env.PORT, () => {
    logger.info(`[api] listening on http://localhost:${env.PORT} (HTTP + Socket.io)`);
  });

  const shutdown = async (): Promise<void> => {
    await io.close(); // also closes the HTTP server
    await Promise.allSettled([
      job?.close(),
      notifications?.close(),
      disconnectMongo(),
      disconnectRedis(),
    ]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void start();
