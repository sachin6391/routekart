// Server-side only: used by app/shop and the route handlers in app/api/shop.
import { CUSTOMER_SESSION_DAYS, shopSlugSchema, type PublicShop } from '@routekart/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { cache } from 'react';
import { API_URL } from '../env';

/**
 * The customer's session token is an httpOnly cookie, one per shop (the path holds the slug).
 * The browser talks only to /api/shop/<slug>/*, and these routes add the token for the API, so
 * page scripts never see it.
 */
const COOKIE = 'rk_customer';
const cookiePath = (slug: string): string => `/api/shop/${slug}`;

export interface ShopRouteContext {
  params: Promise<{ slug: string }>;
}

const apiError = (status: number, code: string, message: string): NextResponse =>
  NextResponse.json({ error: { code, message } }, { status });

export function setShopCookie(res: NextResponse, slug: string, token: string): void {
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: cookiePath(slug),
    maxAge: CUSTOMER_SESSION_DAYS * 24 * 60 * 60,
  });
}

export function clearShopCookie(res: NextResponse, slug: string): void {
  res.cookies.set(COOKIE, '', { httpOnly: true, path: cookiePath(slug), maxAge: 0 });
}

interface ShopCall {
  method: 'GET' | 'POST';
  /** After /shop/<slug>, e.g. "/orders". */
  path: string;
  body?: unknown;
}

/** Calls the API for this shop with the customer's token, and passes its answer on. */
export async function callShopApi(
  req: NextRequest,
  slug: string,
  { method, path, body }: ShopCall,
): Promise<NextResponse> {
  // The slug goes into the API address, so nothing but a real slug may pass.
  if (!shopSlugSchema.safeParse(slug).success) return apiError(404, 'NOT_FOUND', 'Shop not found');
  const token = req.cookies.get(COOKIE)?.value;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/shop/${slug}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return apiError(502, 'API_UNREACHABLE', 'Cannot reach the shop right now. Try again.');
  }
  if (res.status === 204) return new NextResponse(null, { status: 204 });
  const answer = NextResponse.json(await res.json().catch(() => null), { status: res.status });
  // The API no longer accepts this session.
  if (res.status === 401 && token) clearShopCookie(answer, slug);
  return answer;
}

export type ShopResult = { kind: 'ok'; shop: PublicShop } | { kind: 'not-found' | 'error' };

/** Cached per request, so the page and generateMetadata share one call. */
export const loadShop = cache(async (slug: string): Promise<ShopResult> => {
  if (!shopSlugSchema.safeParse(slug).success) return { kind: 'not-found' };
  try {
    const res = await fetch(`${API_URL}/shop/${slug}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) return { kind: 'not-found' };
    if (!res.ok) return { kind: 'error' };
    return { kind: 'ok', shop: (await res.json()) as PublicShop };
  } catch {
    return { kind: 'error' };
  }
});
