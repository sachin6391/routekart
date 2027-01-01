'use client';

import {
  isFinalStatus,
  type CustomerOrder,
  type CustomerOrderPage,
  type CustomerProfile,
  type PlaceOrderInput,
  type PublicProduct,
  type RequestLoginOtpInput,
  type VerifyLoginOtpInput,
} from '@routekart/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiError, networkError, toApiError } from '@/lib/api-error';

/** Status changes show up within this time while an order is on its way. */
const REFRESH_MS = 20_000;

/** Calls our own /api/shop/<slug> routes, which hold the session in a cookie. */
async function shopFetch<T>(slug: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/shop/${slug}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw networkError();
  }
  if (!res.ok) throw await toApiError(res);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const isLoggedOut = (err: unknown): boolean => err instanceof ApiError && err.status === 401;

/** The logged-in customer, or null. */
export function useCustomer(slug: string) {
  return useQuery({
    queryKey: ['shop', slug, 'me'],
    queryFn: () =>
      shopFetch<CustomerProfile>(slug, '/me').catch((err: unknown) => {
        if (isLoggedOut(err)) return null;
        throw err;
      }),
  });
}

/** What the shop sells right now. Needs no login. */
export function useShopProducts(slug: string) {
  return useQuery({
    queryKey: ['shop', slug, 'products'],
    queryFn: async () => (await shopFetch<{ items: PublicProduct[] }>(slug, '/products')).items,
  });
}

/** Places an order. The form shows the error itself. */
export function usePlaceOrder(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: PlaceOrderInput) => shopFetch<CustomerOrder>(slug, '/orders', input),
    meta: { silent: true },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['shop', slug, 'orders'] });
      void client.invalidateQueries({ queryKey: ['shop', slug, 'me'] });
    },
    onError: (err) => {
      if (isLoggedOut(err)) client.setQueryData(['shop', slug, 'me'], null);
      // A price or an item changed: show the new list and total.
      void client.invalidateQueries({ queryKey: ['shop', slug, 'products'] });
    },
  });
}

export function useCustomerOrders(slug: string, page: number) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['shop', slug, 'orders', page],
    queryFn: () => shopFetch<CustomerOrderPage>(slug, `/orders?page=${page}`),
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.items.some((o) => !isFinalStatus(o.status)) ? REFRESH_MS : false,
  });
  // The session ended while the page was open: show the login again.
  const ended = isLoggedOut(query.error);
  useEffect(() => {
    if (ended) client.setQueryData(['shop', slug, 'me'], null);
  }, [ended, client, slug]);
  return query;
}

export function useCustomerSession(slug: string) {
  const client = useQueryClient();
  return {
    requestOtp: (input: RequestLoginOtpInput) =>
      shopFetch<{ resendAfterSeconds: number }>(slug, '/otp', input),
    verifyOtp: async (input: VerifyLoginOtpInput) => {
      await shopFetch(slug, '/verify', input);
      await client.invalidateQueries({ queryKey: ['shop', slug] });
    },
    logout: async () => {
      await shopFetch(slug, '/logout', {});
      client.removeQueries({ queryKey: ['shop', slug, 'orders'] });
      client.setQueryData(['shop', slug, 'me'], null);
    },
  };
}
