import { Router } from 'express';
import * as shop from '../controllers/shop.controller';
import { requireCustomer } from '../middlewares/authenticateCustomer';
import { customerLoginRateLimit } from '../middlewares/rateLimit';

/** The customer side of a shop. Called by the web server, which keeps the session in a cookie. */
export const shopRouter = Router();

shopRouter.get('/:slug', shop.getShop);
shopRouter.post('/:slug/login/otp', customerLoginRateLimit, shop.requestOtp);
shopRouter.post('/:slug/login/verify', customerLoginRateLimit, shop.verifyOtp);
shopRouter.post('/:slug/logout', shop.logout);
shopRouter.get('/:slug/me', requireCustomer, shop.me);
shopRouter.get('/:slug/products', shop.listProducts);
shopRouter.get('/:slug/orders', requireCustomer, shop.listOrders);
shopRouter.post('/:slug/orders', requireCustomer, shop.placeOrder);
