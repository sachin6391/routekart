'use client';

import type { CreateRiderInput, RiderStatus, UpdateRiderInput } from '@routekart/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { RiderRow } from '@/lib/types';

export const ridersKey = ['riders'] as const;

export function useRiders() {
  return useQuery({
    queryKey: ridersKey,
    queryFn: async () => (await apiFetch<{ items: RiderRow[] }>('/riders')).items,
  });
}

/** Riders who can take one more order right now. */
export function isAssignable(rider: RiderRow): boolean {
  return rider.status === 'available' && rider.activeOrders < rider.maxOrders;
}

export function useCreateRider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRiderInput) =>
      apiFetch<{ rider: RiderRow; temporaryPassword: string }>('/riders', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ridersKey }),
  });
}

export function useUpdateRider() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateRiderInput }) =>
      apiFetch<RiderRow>(`/riders/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ridersKey }),
  });
}

export function useSetRiderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: RiderStatus }) =>
      apiFetch<RiderRow>(`/riders/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ridersKey }),
  });
}
