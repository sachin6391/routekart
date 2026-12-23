import { Router } from 'express';
import * as auth from '../controllers/auth.controller';
import { authenticate } from '../middlewares/authenticate';
import { authRateLimit } from '../middlewares/rateLimit';

export const authRouter = Router();

// Rate-limited: the endpoints where passwords can be guessed or accounts spammed.
// refresh/logout/me need a valid signed token, and the web app calls them on every page load.
authRouter.post('/register-business', authRateLimit, auth.registerBusiness);
authRouter.post('/login', authRateLimit, auth.login);
authRouter.post('/refresh', auth.refresh);
authRouter.post('/logout', auth.logout);
authRouter.get('/me', authenticate, auth.me);
