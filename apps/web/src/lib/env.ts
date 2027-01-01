// Written out in full so Next.js can inline it into the browser bundle.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

/** Where this web app is reachable, for links we hand out (tracking links). */
export const WEB_URL = (process.env.NEXT_PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');

const LOOPBACK = new Set(['localhost', '127.0.0.1']);

/**
 * The API URL for pages a customer opens on their own phone. In development API_URL is often
 * http://localhost:4000, which on the phone means the phone itself; when the page was opened
 * through the laptop's LAN IP, use that host instead.
 */
export function publicApiUrl(): string {
  if (typeof window === 'undefined') return API_URL;
  const url = new URL(API_URL);
  const host = window.location.hostname;
  if (LOOPBACK.has(url.hostname) && !LOOPBACK.has(host)) url.hostname = host;
  return url.origin;
}
