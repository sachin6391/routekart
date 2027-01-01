import { Router } from 'express';
import * as riders from '../controllers/rider.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

export const riderRouter = Router();

riderRouter.use(authenticate, authorize('owner', 'dispatcher'));

riderRouter.post('/', riders.createRider);
riderRouter.get('/', riders.listRiders);
riderRouter.get('/live', riders.listLiveRiders);
riderRouter.get('/:id/route', riders.getRiderRoute);
riderRouter.patch('/:id', riders.updateRider);
riderRouter.patch('/:id/status', riders.setRiderStatus);
