'use client';

import {
  SOCKET_EVENTS,
  type RiderRoute,
  type RiderSuggestion,
  type UpdateSettingsInput,
} from '@routekart/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { acquireSocket, releaseSocket } from '@/lib/socket';
import type { Business, Order } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';
import { orderKey, ordersKey } from './use-orders';
import { ridersKey } from './use-riders';

/** GET /orders/:id/suggest-riders: best 3 riders right now (fetched fresh each time it opens). */
export function useSuggestRiders(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['suggest-riders', orderId],
    queryFn: async () =>
      (await apiFetch<{ items: RiderSuggestion[] }>(`/orders/${orderId}/suggest-riders`)).items,
    enabled,
    staleTime: 0,
    gcTime: 0,
  });
}

/** POST /orders/:id/auto-assign: the best rider gets the order. */
export function useAutoAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string) =>
      apiFetch<{ order: Order; rider: RiderSuggestion }>(`/orders/${orderId}/auto-assign`, {
        method: 'POST',
      }),
    onSuccess: ({ order }) => {
      qc.setQueryData(orderKey(order.id), order);
      void qc.invalidateQueries({ queryKey: ordersKey });
      void qc.invalidateQueries({ queryKey: ridersKey });
    },
  });
}

const routeKey = (riderId: string) => ['route', riderId] as const;

/** GET /riders/:id/route, reloaded when the API says that rider's route was recomputed. */
export function useRiderRoute(riderId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!riderId) return;
    const socket = acquireSocket();
    const onRoute = (update: { riderId: string }) => {
      if (update.riderId === riderId) void qc.invalidateQueries({ queryKey: routeKey(riderId) });
    };
    socket.on(SOCKET_EVENTS.BUSINESS_ROUTE_UPDATE, onRoute);
    return () => {
      socket.off(SOCKET_EVENTS.BUSINESS_ROUTE_UPDATE, onRoute);
      releaseSocket();
    };
  }, [qc, riderId]);

  return useQuery({
    queryKey: routeKey(riderId ?? ''),
    queryFn: () => apiFetch<RiderRoute>(`/riders/${riderId}/route`),
    enabled: !!riderId,
  });
}

/** PATCH /settings (owner only); the new settings go into the logged-in business. */
export function useUpdateSettings() {
  const { updateBusiness } = useAuth();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) =>
      apiFetch<Business>('/settings', { method: 'PATCH', body: input }),
    onSuccess: updateBusiness,
  });
}
