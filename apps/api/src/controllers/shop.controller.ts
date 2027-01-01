import {
  customerOrdersQuerySchema,
  placeOrderSchema,
  requestLoginOtpSchema,
  verifyLoginOtpSchema,
} from '@routekart/shared';
import type { Request, Response } from 'express';
import { readBearerToken } from '../middlewares/authenticate';
import { getCustomer, readSlug } from '../middlewares/authenticateCustomer';
import * as customerAuth from '../services/customer-auth.service';
import * as customerOrders from '../services/customer-orders.service';
import * as products from '../services/product.service';

/** GET /shop/:slug, public. */
export async function getShop(req: Request, res: Response): Promise<void> {
  res.json(customerOrders.toPublicShop(await customerAuth.findShop(readSlug(req))));
}

export async function requestOtp(req: Request, res: Response): Promise<void> {
  const { phone } = requestLoginOtpSchema.parse(req.body);
  res.json(await customerAuth.requestLoginOtp(readSlug(req), phone));
}

export async function verifyOtp(req: Request, res: Response): Promise<void> {
  const input = verifyLoginOtpSchema.parse(req.body);
  const { token } = await customerAuth.verifyLoginOtp(readSlug(req), input);
  res.json({ token });
}

export async function logout(req: Request, res: Response): Promise<void> {
  await customerAuth.logoutCustomer(readSlug(req), readBearerToken(req));
  res.status(204).end();
}

export async function me(req: Request, res: Response): Promise<void> {
  res.json(await customerOrders.getCustomerProfile(getCustomer(req)));
}

export async function listOrders(req: Request, res: Response): Promise<void> {
  const query = customerOrdersQuerySchema.parse(req.query);
  res.json(await customerOrders.listCustomerOrders(getCustomer(req), query));
}

/** GET /shop/:slug/products, public: what the shop sells right now. */
export async function listProducts(req: Request, res: Response): Promise<void> {
  const business = await customerAuth.findShop(readSlug(req));
  res.json({ items: await products.listPublicProducts(business.id as string) });
}

export async function placeOrder(req: Request, res: Response): Promise<void> {
  const input = placeOrderSchema.parse(req.body);
  res.status(201).json(await customerOrders.placeCustomerOrder(getCustomer(req), input));
}
