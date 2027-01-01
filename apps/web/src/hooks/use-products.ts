'use client';

import type { CreateProductInput, Product, UpdateProductInput } from '@routekart/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';

const productsKey = ['products'] as const;

/** The items on the shop's customer page. */
export function useProducts() {
  return useQuery({
    queryKey: productsKey,
    queryFn: async () => (await apiFetch<{ items: Product[] }>('/products')).items,
  });
}

/** Adds an item, or changes the one with this id. */
export function useSaveProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      save:
        { id?: undefined; input: CreateProductInput } | { id: string; input: UpdateProductInput },
    ) =>
      save.id
        ? apiFetch<Product>(`/products/${save.id}`, { method: 'PATCH', body: save.input })
        : apiFetch<Product>('/products', { method: 'POST', body: save.input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: productsKey }),
  });
}

export function useDeleteProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<unknown>(`/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: productsKey }),
  });
}
