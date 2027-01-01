// Server-side only: used by the route handlers in app/api/session.
import { NextResponse, type NextRequest } from 'next/server';
import { API_URL } from '../env';

export const REFRESH_COOKIE = 'rk_refresh';
const SEVEN_DAYS = 7 * 24 * 60 * 60;

/**
 * httpOnly: page scripts cannot read it. sameSite strict: other sites cannot make the browser
 * send it. path: sent only to /api/session/*, never to pages or other routes.
 */
export function setRefreshCookie(res: NextResponse, token: string): void {
  res.cookies.set(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/session',
    maxAge: SEVEN_DAYS,
  });
}

export function clearRefreshCookie(res: NextResponse): void {
  res.cookies.set(REFRESH_COOKIE, '', { httpOnly: true, path: '/api/session', maxAge: 0 });
}

export function readRefreshCookie(req: NextRequest): string | undefined {
  return req.cookies.get(REFRESH_COOKIE)?.value;
}

export interface ApiResult {
  status: number;
  body: Record<string, unknown> | null;
}

/** Server-to-server call to the API. Passes the browser's IP on for the API's logs and rate limits. */
export async function postToApi(
  path: string,
  payload: unknown,
  req: NextRequest,
): Promise<ApiResult> {
  const forwardedFor = req.headers.get('x-forwarded-for');
  try {
    const res = await fetch(API_URL + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(forwardedFor ? { 'X-Forwarded-For': forwardedFor } : {}),
      },
      body: JSON.stringify(payload ?? {}),
      cache: 'no-store',
    });
    const body =
      res.status === 204
        ? null
        : ((await res.json().catch(() => null)) as Record<string, unknown> | null);
    return { status: res.status, body };
  } catch {
    return {
      status: 502,
      body: {
        error: {
          code: 'API_UNREACHABLE',
          message: 'Cannot reach the API. Check that it is running.',
        },
      },
    };
  }
}

/**
 * For login and register: keeps the refresh token in the cookie and returns everything else
 * (access token, user, business) to the browser.
 */
export function respondWithSession(result: ApiResult): NextResponse {
  const { status, body } = result;
  if (status < 200 || status >= 300 || !body || typeof body.refreshToken !== 'string') {
    return NextResponse.json(body, { status: status >= 200 && status < 300 ? 502 : status });
  }
  const { refreshToken, ...rest } = body;
  const res = NextResponse.json(rest, { status });
  setRefreshCookie(res, refreshToken);
  return res;
}

export async function readJson(req: NextRequest): Promise<unknown> {
  return req.json().catch(() => null);
}
