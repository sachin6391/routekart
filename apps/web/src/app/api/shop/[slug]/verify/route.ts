import { NextResponse, type NextRequest } from 'next/server';
import { readJson } from '@/lib/server/session-cookie';
import { callShopApi, setShopCookie, type ShopRouteContext } from '@/lib/server/shop-session';

/** Checks the OTP. The session token goes into the cookie and never to the page. */
export async function POST(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  const body = (await readJson(req)) ?? {};
  const answer = await callShopApi(req, slug, { method: 'POST', path: '/login/verify', body });
  if (!answer.ok) return answer;
  const { token } = (await answer.json()) as { token: string };
  const res = new NextResponse(null, { status: 204 });
  setShopCookie(res, slug, token);
  return res;
}
