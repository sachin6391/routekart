import { Router } from 'express';
import * as settings from '../controllers/settings.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';

/** The shop's own settings. Only the owner may change them. */
export const settingsRouter = Router();

settingsRouter.patch('/', authenticate, authorize('owner'), settings.updateSettings);
