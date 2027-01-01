import { customerOrdersQuerySchema } from '@routekart/shared';
import type { NextRequest } from 'next/server';
import { readJson } from '@/lib/server/session-cookie';
import { callShopApi, type ShopRouteContext } from '@/lib/server/shop-session';

export async function GET(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  const query = customerOrdersQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  const page = query.success ? query.data.page : 1;
  return callShopApi(req, slug, { method: 'GET', path: `/orders?page=${page}` });
}

/** Places an order. The API checks it against the shop's own items and prices. */
export async function POST(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  const body = (await readJson(req)) ?? {};
  return callShopApi(req, slug, { method: 'POST', path: '/orders', body });
}
