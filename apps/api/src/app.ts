import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { requestLogger } from './middlewares/requestLogger';
import { authRouter } from './routes/auth.routes';
import { healthRouter } from './routes/health.routes';
import { meRouter, orderRouter } from './routes/order.routes';
import { riderRouter } from './routes/rider.routes';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger);
  // Bearer tokens only, no cookies, so credentials stay off.
  app.use(cors({ origin: env.WEB_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/riders', riderRouter);
  app.use('/orders', orderRouter);
  app.use('/me', meRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
