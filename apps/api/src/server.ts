import { env } from './config/env';
import { connectMongo, disconnectMongo } from './config/mongo';
import { connectRedis, disconnectRedis } from './config/redis';
import { createApp } from './app';
import { logger } from './lib/logger';

async function start(): Promise<void> {
  connectRedis(env.REDIS_URL);
  try {
    await connectMongo(env.MONGODB_URI);
  } catch (err) {
    // Keep the server up so /health can show what is wrong.
    logger.error({ err }, '[mongo] could not connect');
  }

  const server = createApp().listen(env.PORT, () => {
    logger.info(`[api] listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (): Promise<void> => {
    server.close();
    await Promise.allSettled([disconnectMongo(), disconnectRedis()]);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void start();
