import { SOCKET_EVENTS, type RiderRoute } from '@routekart/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { onRiderSocketEvent } from '@/lib/tracking/rider-socket';
import { myOrdersKey } from './use-orders';

export const myRouteKey = ['me', 'route'] as const;

/**
 * GET /me/route: my active orders in the best visiting order, with ETAs. Reloaded when the API
 * says the route changed (socket, while on duty) and whenever my order list reloads.
 */
export function useMyRoute(ordersUpdatedAt: number) {
  const qc = useQueryClient();

  useEffect(
    () =>
      onRiderSocketEvent(SOCKET_EVENTS.RIDER_ROUTE, () => {
        void qc.invalidateQueries({ queryKey: myRouteKey });
        void qc.invalidateQueries({ queryKey: myOrdersKey });
      }),
    [qc],
  );

  useEffect(() => {
    if (ordersUpdatedAt) void qc.invalidateQueries({ queryKey: myRouteKey });
  }, [qc, ordersUpdatedAt]);

  return useQuery({
    queryKey: myRouteKey,
    queryFn: () => apiFetch<RiderRoute>('/me/route'),
  });
}
