import type { Business, Order, Rider, User } from '@routekart/shared';

export type { Business, Order, User };

/** GET /riders adds the rider's name and phone from their user. */
export type RiderRow = Rider & { name?: string; phone?: string };

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface CurrentUser {
  user: User;
  business: Business;
}
