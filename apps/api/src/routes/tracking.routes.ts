import { Router } from 'express';
import * as tracking from '../controllers/tracking.controller';
import { trackRateLimit } from '../middlewares/rateLimit';

/** The customer's tracking page. No login: the token in the link is the key. */
export const trackingRouter = Router();

trackingRouter.use(trackRateLimit);
trackingRouter.get('/:token', tracking.getTracking);
