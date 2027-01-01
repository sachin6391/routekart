import { NextResponse, type NextRequest } from 'next/server';
import { callShopApi, clearShopCookie, type ShopRouteContext } from '@/lib/server/shop-session';

/** Ends the session at the API and deletes the cookie. Always succeeds for the browser. */
export async function POST(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  await callShopApi(req, slug, { method: 'POST', path: '/logout' });
  const res = new NextResponse(null, { status: 204 });
  clearShopCookie(res, slug);
  return res;
}
