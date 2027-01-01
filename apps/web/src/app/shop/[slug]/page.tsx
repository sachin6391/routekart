import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopView } from '@/components/shop/shop-view';
import { loadShop } from '@/lib/server/shop-session';

/** The customer's page for one shop: see the items, log in with an OTP, order, and see your orders. */

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await loadShop((await params).slug);
  return {
    title: result.kind === 'ok' ? result.shop.name : 'Your shop',
    description: 'Order online and track your deliveries.',
  };
}

export default async function ShopPage({ params }: Props) {
  const result = await loadShop((await params).slug);
  if (result.kind === 'not-found') notFound();
  return <ShopView shop={result.kind === 'ok' ? result.shop : null} />;
}
