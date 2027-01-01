import cors from 'cors';
import express, { type Express } from 'express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { requestLogger } from './middlewares/requestLogger';
import { authRouter } from './routes/auth.routes';
import { healthRouter } from './routes/health.routes';
import { meRouter } from './routes/me.routes';
import { orderRouter } from './routes/order.routes';
import { productRouter } from './routes/product.routes';
import { riderRouter } from './routes/rider.routes';
import { settingsRouter } from './routes/settings.routes';
import { shopRouter } from './routes/shop.routes';
import { trackingRouter } from './routes/tracking.routes';
import { uploadRouter } from './routes/upload.routes';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger);
  // Bearer tokens only, no cookies, so credentials stay off.
  app.use(express.json({ limit: '100kb' }));

  // Public, read-only and without credentials, so any origin may read it (the customer's
  // phone opens the page from wherever the web app is served).
  app.use('/track', cors({ origin: '*' }), trackingRouter);

  app.use(cors({ origin: env.WEB_ORIGIN }));

  app.use('/health', healthRouter);
  app.use('/auth', authRouter);
  app.use('/riders', riderRouter);
  app.use('/orders', orderRouter);
  app.use('/me', meRouter);
  app.use('/uploads', uploadRouter);
  app.use('/settings', settingsRouter);
  app.use('/products', productRouter);
  app.use('/shop', shopRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
