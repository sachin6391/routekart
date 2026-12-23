/**
 * Browser-side session state.
 *
 * - The access token lives only in this module's memory: never in localStorage, so a script
 *   injected into the page cannot read it after a reload, and it is gone when the tab closes.
 * - The refresh token is an httpOnly cookie set by our own Next.js routes (/api/session/*).
 *   JavaScript cannot read it; the browser sends it only to /api/session on this origin.
 */

let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;
const expiredListeners = new Set<() => void>();

export const getAccessToken = (): string | null => accessToken;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

async function requestNewAccessToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/session/refresh', { method: 'POST' });
    if (!res.ok) return null;
    const body = (await res.json()) as { accessToken: string };
    return body.accessToken;
  } catch {
    return null;
  }
}

/**
 * Gets a new access token using the refresh cookie. Calls made at the same time share one
 * request. Across tabs, a Web Lock makes refreshes take turns: refresh tokens are single-use,
 * so two tabs refreshing with the same cookie would look like token theft to the API.
 */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const token =
        typeof navigator !== 'undefined' && 'locks' in navigator
          ? await navigator.locks.request('routekart-refresh', requestNewAccessToken)
          : await requestNewAccessToken();
      accessToken = token;
      return token;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export function onSessionExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

export function notifySessionExpired(): void {
  accessToken = null;
  expiredListeners.forEach((listener) => listener());
}
