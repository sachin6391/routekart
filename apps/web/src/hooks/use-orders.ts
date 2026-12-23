'use client';

import type { ChangeOrderStatusInput, CreateOrderInput, OrderStatus } from '@routekart/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { Order, Page } from '@/lib/types';
import { ridersKey } from './use-riders';

export interface OrderFilters {
  status?: OrderStatus;
  riderId?: string;
  /** YYYY-MM-DD, India time */
  date?: string;
  page: number;
  limit: number;
}

export const ordersKey = ['orders'] as const;
export const orderKey = (id: string) => ['order', id] as const;

export function useOrders(filters: OrderFilters) {
  return useQuery({
    queryKey: [...ordersKey, filters],
    queryFn: () => apiFetch<Page<Order>>('/orders', { query: { ...filters } }),
    placeholderData: keepPreviousData, // keep the old page on screen while the next one loads
  });
}

export function useOrder(id: string | null) {
  return useQuery({
    queryKey: orderKey(id ?? ''),
    queryFn: () => apiFetch<Order>(`/orders/${id}`),
    enabled: !!id,
  });
}

/** After any order change: the list, that order, and rider load counts may all be stale. */
function useRefreshAfterOrderChange() {
  const qc = useQueryClient();
  return (order: Order) => {
    qc.setQueryData(orderKey(order.id), order);
    void qc.invalidateQueries({ queryKey: ordersKey });
    void qc.invalidateQueries({ queryKey: ridersKey });
  };
}

export function useCreateOrder() {
  const refresh = useRefreshAfterOrderChange();
  return useMutation({
    mutationFn: (input: CreateOrderInput) => apiFetch<Order>('/orders', { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}

export function useAssignOrder() {
  const refresh = useRefreshAfterOrderChange();
  return useMutation({
    mutationFn: ({ orderId, riderId }: { orderId: string; riderId: string }) =>
      apiFetch<Order>(`/orders/${orderId}/assign`, { method: 'POST', body: { riderId } }),
    onSuccess: refresh,
  });
}

export function useChangeOrderStatus() {
  const refresh = useRefreshAfterOrderChange();
  return useMutation({
    mutationFn: ({ orderId, input }: { orderId: string; input: ChangeOrderStatusInput }) =>
      apiFetch<Order>(`/orders/${orderId}/status`, { method: 'POST', body: input }),
    onSuccess: refresh,
  });
}
