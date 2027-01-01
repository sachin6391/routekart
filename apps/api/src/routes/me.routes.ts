import { Router } from 'express';
import * as me from '../controllers/me.controller';
import * as orders from '../controllers/order.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

/** Routes for the logged-in rider. */
export const meRouter = Router();

meRouter.use(authenticate, authorize('rider'));

meRouter.get('/orders', orders.listMyOrders);
meRouter.post('/duty/start', me.startDuty);
meRouter.post('/duty/stop', me.stopDuty);
meRouter.post('/locations', me.postLocations);
meRouter.get('/route', me.getMyRoute);
