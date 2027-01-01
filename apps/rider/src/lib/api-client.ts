import { API_URL } from './env';
import { ApiError, networkError, timeoutError, toApiError } from './api-error';
import {
  clearTokens,
  ensureTokensLoaded,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from './token-store';

const TIMEOUT_MS = 15_000;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  /** Send without the access token and without the refresh-on-401 retry (login, refresh, logout). */
  anonymous?: boolean;
}

const expiredListeners = new Set<() => void>();
let refreshing: Promise<string | null> | null = null;

export function onSessionExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

async function endSession(): Promise<void> {
  await clearTokens();
  expiredListeners.forEach((listener) => listener());
}

async function send(
  path: string,
  options: RequestOptions,
  token: string | null,
): Promise<Response> {
  if (!API_URL)
    throw new ApiError(0, 'NO_API_URL', 'EXPO_PUBLIC_API_URL is not set in apps/rider/.env');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  // Mobile networks hang instead of failing; give up after a while so the rider can retry.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(API_URL + path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    throw controller.signal.aborted ? timeoutError() : networkError();
  } finally {
    clearTimeout(timer);
  }
}

async function requestNewTokens(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;
  const res = await send('/auth/refresh', { method: 'POST', body: { refreshToken } }, null);
  if (!res.ok) {
    // Only a definite "no" ends the session; a network problem throws above and keeps the tokens.
    if (res.status === 401) return null;
    throw await toApiError(res);
  }
  const tokens = (await res.json()) as { accessToken: string; refreshToken: string };
  await saveTokens(tokens);
  return tokens.accessToken;
}

/** Concurrent 401s share one refresh: refresh tokens are single-use. */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= requestNewTokens().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/**
 * The one way the rider app calls the API. Adds the access token; on a 401 it refreshes the
 * tokens once and retries. If the refresh is refused, the session ends and the app shows login.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!options.anonymous) await ensureTokensLoaded();
  let res = await send(path, options, options.anonymous ? null : getAccessToken());

  if (res.status === 401 && !options.anonymous) {
    const token = await refreshAccessToken();
    if (!token) {
      await endSession();
      throw new ApiError(401, 'SESSION_ENDED', 'Please log in again.\nDobara login karo.');
    }
    res = await send(path, options, token);
    if (res.status === 401) await endSession();
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
