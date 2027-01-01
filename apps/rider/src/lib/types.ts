import type { Business, Order, OrderStatus, User } from '@routekart/shared';

export type { Business, Order, OrderStatus, User };

export interface CurrentUser {
  user: User;
  business: Business;
}

export interface LoginResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

/**
 * The statuses a rider may set with POST /orders/:id/status. The API enforces the same list
 * (RIDER_TARGETS in apps/api/src/services/order.service.ts); buttons are further limited by
 * canTransition. DELIVERED is not here: it needs proof, on the Deliver screen (/deliver/[id]).
 */
export const RIDER_ACTIONS: readonly OrderStatus[] = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'FAILED'];
