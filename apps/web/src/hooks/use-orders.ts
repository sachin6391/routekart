'use client';

import {
  SOCKET_EVENTS,
  type BusinessOrderUpdate,
  type ChangeOrderStatusInput,
  type CreateOrderInput,
  type OrderStatus,
} from '@routekart/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api-client';
import { acquireSocket, releaseSocket } from '@/lib/socket';
import type { Order, Page } from '@/lib/types';
import { ridersKey } from './use-riders';

export interface OrderFilters {
  status?: OrderStatus;
  riderId?: string;
  /** YYYY-MM-DD, India time */
  date?: string;
  /** Only flagged orders (far deliveries). */
  flagged?: 'true';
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
    mutationFn: (input: CreateOrderInput) =>
      apiFetch<Order>('/orders', { method: 'POST', body: input }),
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

/**
 * Live order changes (e.g. a rider delivered): reloads the list and that order. Also reloads
 * after a reconnect, for anything missed meanwhile.
 */
export function useOrderEvents() {
  const qc = useQueryClient();
  useEffect(() => {
    const socket = acquireSocket();
    const onUpdate = (update: BusinessOrderUpdate) => {
      void qc.invalidateQueries({ queryKey: ordersKey });
      void qc.invalidateQueries({ queryKey: orderKey(update.orderId) });
      void qc.invalidateQueries({ queryKey: ridersKey });
    };
    const onReconnect = () => void qc.invalidateQueries({ queryKey: ordersKey });
    socket.on(SOCKET_EVENTS.BUSINESS_ORDER_UPDATE, onUpdate);
    socket.io.on('reconnect', onReconnect);
    return () => {
      socket.off(SOCKET_EVENTS.BUSINESS_ORDER_UPDATE, onUpdate);
      socket.io.off('reconnect', onReconnect);
      releaseSocket();
    };
  }, [qc]);
}

/** Tells staff, on every dashboard page, that a customer placed an order. */
export function useNewOrderAlert(onOpen: () => void) {
  const qc = useQueryClient();
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  });
  useEffect(() => {
    const socket = acquireSocket();
    const onUpdate = (update: BusinessOrderUpdate) => {
      if (!update.placedByCustomer) return;
      void qc.invalidateQueries({ queryKey: ordersKey });
      toast.info(`New order ${update.orderNo} from a customer`, {
        duration: 30_000,
        action: { label: 'View orders', onClick: () => open.current() },
      });
    };
    socket.on(SOCKET_EVENTS.BUSINESS_ORDER_UPDATE, onUpdate);
    return () => {
      socket.off(SOCKET_EVENTS.BUSINESS_ORDER_UPDATE, onUpdate);
      releaseSocket();
    };
  }, [qc]);
}
