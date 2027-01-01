import type {
  ChangeOrderStatusInput,
  DeliverOrderInput,
  DeliverOrderResult,
} from '@routekart/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { Order } from '@/lib/types';

export const myOrdersKey = ['me', 'orders'] as const;
export const orderKey = (id: string) => ['order', id] as const;

/** GET /me/orders: everything still with me, plus what I finished today. */
export function useMyOrders() {
  return useQuery({
    queryKey: myOrdersKey,
    queryFn: async () => (await apiFetch<{ items: Order[] }>('/me/orders')).items,
  });
}

export function useOrder(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: orderKey(id),
    queryFn: () => apiFetch<Order>(`/orders/${id}`),
    // Show the copy from the Today list at once, then refresh it.
    initialData: () => qc.getQueryData<Order[]>(myOrdersKey)?.find((o) => o.id === id),
    initialDataUpdatedAt: () => qc.getQueryState(myOrdersKey)?.dataUpdatedAt,
  });
}

export function useChangeStatus(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangeOrderStatusInput) =>
      apiFetch<Order>(`/orders/${orderId}/status`, { method: 'POST', body: input }),
    onSuccess: (order) => {
      qc.setQueryData(orderKey(order.id), order);
      void qc.invalidateQueries({ queryKey: myOrdersKey });
    },
    // e.g. 409 when the shop cancelled or reassigned it meanwhile: show the order as it is now.
    onError: () => {
      void qc.invalidateQueries({ queryKey: orderKey(orderId) });
      void qc.invalidateQueries({ queryKey: myOrdersKey });
    },
  });
}

export type DeliverResponse = DeliverOrderResult<Order>;

/** POST /orders/:id/deliver with the OTP or photo proof. */
export function useDeliver(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DeliverOrderInput) =>
      apiFetch<DeliverResponse>(`/orders/${orderId}/deliver`, { method: 'POST', body: input }),
    onSuccess: ({ order }) => {
      qc.setQueryData(orderKey(order.id), order);
      void qc.invalidateQueries({ queryKey: myOrdersKey });
    },
    // 409: the shop changed the order meanwhile; show it as it is now.
    onError: () => void qc.invalidateQueries({ queryKey: orderKey(orderId) }),
  });
}
