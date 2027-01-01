import type { NextRequest } from 'next/server';
import { callShopApi, type ShopRouteContext } from '@/lib/server/shop-session';

export async function GET(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  return callShopApi(req, slug, { method: 'GET', path: '/me' });
}
