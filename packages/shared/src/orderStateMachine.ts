import type { OrderStatus } from './types';

export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  CREATED: ['ASSIGNED', 'CANCELLED'],
  ASSIGNED: ['PICKED_UP', 'CANCELLED', 'CREATED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'FAILED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  FAILED: [],
  CANCELLED: [],
};

export class InvalidTransitionError extends Error {
  readonly code = 'INVALID_TRANSITION';

  constructor(
    readonly from: OrderStatus,
    readonly to: OrderStatus,
  ) {
    super(buildMessage(from, to));
    this.name = 'InvalidTransitionError';
  }
}

function buildMessage(from: OrderStatus, to: OrderStatus): string {
  const allowed = ORDER_TRANSITIONS[from];
  if (allowed.length === 0) {
    return `Cannot change order status from ${from} to ${to}: ${from} is a final status.`;
  }
  return `Cannot change order status from ${from} to ${to}. Allowed from ${from}: ${allowed.join(', ')}.`;
}

export function isFinalStatus(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status].length === 0;
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}
