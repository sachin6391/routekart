import { trackingTokenSchema, type PublicTracking } from '@routekart/shared';
import { cache } from 'react';
import { API_URL } from '@/lib/env';

export type TrackingResult =
  { kind: 'ok'; data: PublicTracking } | { kind: 'not-found' } | { kind: 'error' };

/**
 * GET /track/:token from the Next.js server, for the first render and the link preview.
 * Cached per request, so the page and generateMetadata share one call.
 */
export const loadTracking = cache(async (token: string): Promise<TrackingResult> => {
  if (!trackingTokenSchema.safeParse(token).success) return { kind: 'not-found' };
  try {
    const res = await fetch(`${API_URL}/track/${token}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) return { kind: 'not-found' };
    if (!res.ok) return { kind: 'error' };
    return { kind: 'ok', data: (await res.json()) as PublicTracking };
  } catch {
    return { kind: 'error' };
  }
});
