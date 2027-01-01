import type { NextRequest } from 'next/server';
import { readJson } from '@/lib/server/session-cookie';
import { callShopApi, type ShopRouteContext } from '@/lib/server/shop-session';

/** Asks the API to send a login OTP by SMS. */
export async function POST(req: NextRequest, { params }: ShopRouteContext) {
  const { slug } = await params;
  const body = (await readJson(req)) ?? {};
  return callShopApi(req, slug, { method: 'POST', path: '/login/otp', body });
}
