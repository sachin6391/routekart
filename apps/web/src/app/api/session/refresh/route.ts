import { NextResponse, type NextRequest } from 'next/server';
import {
  clearRefreshCookie,
  postToApi,
  readRefreshCookie,
  setRefreshCookie,
} from '@/lib/server/session-cookie';

/** Swaps the refresh cookie for a new access token (and a new, rotated refresh cookie). */
export async function POST(req: NextRequest) {
  const refreshToken = readRefreshCookie(req);
  if (!refreshToken) {
    return NextResponse.json(
      { error: { code: 'NO_SESSION', message: 'Not logged in' } },
      { status: 401 },
    );
  }

  const { status, body } = await postToApi('/auth/refresh', { refreshToken }, req);
  if (status !== 200 || typeof body?.refreshToken !== 'string') {
    const res = NextResponse.json(body, { status: status === 200 ? 502 : status });
    // Only a definite "no" from the API ends the session; a network blip keeps the cookie.
    if (status === 401) clearRefreshCookie(res);
    return res;
  }

  const res = NextResponse.json({
    accessToken: body.accessToken,
    accessTokenExpiresIn: body.accessTokenExpiresIn,
  });
  setRefreshCookie(res, body.refreshToken);
  return res;
}
