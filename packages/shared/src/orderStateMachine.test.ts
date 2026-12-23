import {
  assertTransition,
  canTransition,
  InvalidTransitionError,
  isFinalStatus,
} from './orderStateMachine';
import { ORDER_STATUSES, type OrderStatus } from './types';

// Written out by hand on purpose, so the test does not just mirror ORDER_TRANSITIONS.
const ALLOWED: ReadonlyArray<[OrderStatus, OrderStatus]> = [
  ['CREATED', 'ASSIGNED'],
  ['CREATED', 'CANCELLED'],
  ['ASSIGNED', 'PICKED_UP'],
  ['ASSIGNED', 'CANCELLED'],
  ['ASSIGNED', 'CREATED'],
  ['PICKED_UP', 'OUT_FOR_DELIVERY'],
  ['PICKED_UP', 'FAILED'],
  ['PICKED_UP', 'CANCELLED'],
  ['OUT_FOR_DELIVERY', 'DELIVERED'],
  ['OUT_FOR_DELIVERY', 'FAILED'],
];

const isAllowed = (from: OrderStatus, to: OrderStatus): boolean =>
  ALLOWED.some(([f, t]) => f === from && t === to);

const ALL_PAIRS = ORDER_STATUSES.flatMap((from) =>
  ORDER_STATUSES.map((to) => [from, to] as [OrderStatus, OrderStatus]),
);
const BLOCKED = ALL_PAIRS.filter(([from, to]) => !isAllowed(from, to));

describe('orderStateMachine', () => {
  it('covers every pair of statuses', () => {
    expect(ALLOWED.length + BLOCKED.length).toBe(49);
  });

  describe.each(ALLOWED)('allowed: %s -> %s', (from, to) => {
    it('canTransition returns true', () => {
      expect(canTransition(from, to)).toBe(true);
    });
    it('assertTransition does not throw', () => {
      expect(() => assertTransition(from, to)).not.toThrow();
    });
  });

  describe.each(BLOCKED)('blocked: %s -> %s', (from, to) => {
    it('canTransition returns false', () => {
      expect(canTransition(from, to)).toBe(false);
    });
    it('assertTransition throws InvalidTransitionError', () => {
      expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
    });
  });

  it('puts from, to and a readable message on the error', () => {
    try {
      assertTransition('CREATED', 'DELIVERED');
      throw new Error('expected assertTransition to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(InvalidTransitionError);
      const e = err as InvalidTransitionError;
      expect(e.code).toBe('INVALID_TRANSITION');
      expect(e.from).toBe('CREATED');
      expect(e.to).toBe('DELIVERED');
      expect(e.message).toBe(
        'Cannot change order status from CREATED to DELIVERED. Allowed from CREATED: ASSIGNED, CANCELLED.',
      );
    }
  });

  it('says when the status is final', () => {
    expect(() => assertTransition('DELIVERED', 'CREATED')).toThrow(/DELIVERED is a final status/);
  });

  it.each(['DELIVERED', 'FAILED', 'CANCELLED'] as const)('%s is final', (status) => {
    expect(isFinalStatus(status)).toBe(true);
  });

  it.each(['CREATED', 'ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'] as const)(
    '%s is not final',
    (status) => {
      expect(isFinalStatus(status)).toBe(false);
    },
  );
});
