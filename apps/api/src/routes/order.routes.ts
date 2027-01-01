import { Router } from 'express';
import * as orders from '../controllers/order.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

export const orderRouter = Router();
const staff = authorize('owner', 'dispatcher');

orderRouter.use(authenticate);

orderRouter.post('/', staff, orders.createOrder);
orderRouter.get('/', staff, orders.listOrders);
orderRouter.get('/:id', orders.getOrder); // riders: only their own
orderRouter.post('/:id/assign', staff, orders.assignOrder);
orderRouter.get('/:id/suggest-riders', staff, orders.suggestRiders);
orderRouter.post('/:id/auto-assign', staff, orders.autoAssignOrder);
orderRouter.post('/:id/status', orders.changeOrderStatus); // riders: only their own
orderRouter.post('/:id/deliver', authorize('rider'), orders.deliverOrder); // own orders only
