import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TrackingView } from '@/components/track/tracking-view';
import { WEB_URL } from '@/lib/env';
import { loadTracking } from '@/lib/server/tracking';

/**
 * Public tracking page for the customer: /track/<token>. No login and no sidebar.
 * The first render uses data loaded on the server (also used for the link preview); after that
 * the page stays live over Socket.io.
 */

interface Props {
  params: Promise<{ token: string }>;
}

const STATUS_LINE: Record<string, string> = {
  CREATED: 'Your order is being prepared.',
  ASSIGNED: 'Your order is being prepared.',
  PICKED_UP: 'Your order has been picked up.',
  OUT_FOR_DELIVERY: 'Your order is on the way. Track the rider live.',
  DELIVERED: 'Your order has been delivered.',
  FAILED: 'The delivery could not be completed.',
  CANCELLED: 'This order was cancelled.',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const result = await loadTracking(token);
  const title =
    result.kind === 'ok'
      ? `${result.data.business.name}: order ${result.data.orderNo}`
      : 'Track your order';
  const description =
    result.kind === 'ok'
      ? (STATUS_LINE[result.data.status] ?? 'Track your delivery live.')
      : 'Track your delivery live.';

  return {
    title,
    description,
    // Absolute image URLs in link previews need a base; WhatsApp ignores relative ones.
    metadataBase: WEB_URL ? new URL(WEB_URL) : undefined,
    // Private to whoever has the link.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: 'website', siteName: 'RouteKart' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function TrackPage({ params }: Props) {
  const { token } = await params;
  const result = await loadTracking(token);
  if (result.kind === 'not-found') notFound();
  // If the server could not reach the API, the browser tries itself (with retry).
  return <TrackingView token={token} initial={result.kind === 'ok' ? result.data : null} />;
}
