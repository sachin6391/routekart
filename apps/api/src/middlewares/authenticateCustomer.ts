import { shopSlugSchema } from '@routekart/shared';
import type { NextFunction, Request, Response } from 'express';
import { notFound, unauthorized } from '../lib/errors';
import { authenticateCustomer, type CustomerContext } from '../services/customer-auth.service';
import { readBearerToken } from './authenticate';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      customer?: CustomerContext;
    }
  }
}

export function readSlug(req: Request): string {
  const slug = shopSlugSchema.safeParse(req.params.slug);
  if (!slug.success) throw notFound('Shop');
  return slug.data;
}

/** For /shop/:slug routes: the caller must have a customer session at that shop. */
export async function requireCustomer(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  req.customer = await authenticateCustomer(readSlug(req), readBearerToken(req));
  next();
}

export function getCustomer(req: Request): CustomerContext {
  if (!req.customer) throw unauthorized();
  return req.customer;
}
