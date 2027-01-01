import { API_URL } from './env';
import { networkError, toApiError } from './api-error';
import { getAccessToken, notifySessionExpired, refreshAccessToken } from './session';

type Query = Record<string, string | number | undefined | null>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(API_URL + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function send(url: string, options: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw networkError();
  }
}

/**
 * The one way the web app calls the API. Adds the access token; on a 401 it refreshes the
 * token once and retries. If that fails too, the session is over and the user goes to /login.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = buildUrl(path, options.query);
  let res = await send(url, options, getAccessToken());

  if (res.status === 401) {
    const token = await refreshAccessToken();
    if (!token) {
      notifySessionExpired();
      throw await toApiError(res);
    }
    res = await send(url, options, token);
    if (res.status === 401) notifySessionExpired();
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
