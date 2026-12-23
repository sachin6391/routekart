import { NextResponse, type NextRequest } from 'next/server';
import { clearRefreshCookie, postToApi, readRefreshCookie } from '@/lib/server/session-cookie';

/** Revokes the refresh token at the API and deletes the cookie. Always succeeds for the browser. */
export async function POST(req: NextRequest) {
  const refreshToken = readRefreshCookie(req);
  if (refreshToken) await postToApi('/auth/logout', { refreshToken }, req);
  const res = new NextResponse(null, { status: 204 });
  clearRefreshCookie(res);
  return res;
}
