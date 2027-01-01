'use client';

import type { CustomerOrder, CustomerProfile, PublicShop } from '@routekart/shared';
import { ArrowLeft, LogOut, Phone } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCart } from '@/hooks/use-cart';
import { useCustomer, useCustomerSession, useShopProducts } from '@/hooks/use-customer';
import { errorMessage } from '@/lib/api-error';
import { Checkout } from './checkout';
import { CustomerLogin } from './customer-login';
import { CustomerOrders } from './customer-orders';
import { ShopMenu } from './shop-menu';

export function ShopView({ shop }: { shop: PublicShop | null }) {
  return (
    <main className="mx-auto min-h-dvh max-w-lg space-y-6 p-4">
      {shop ? (
        <>
          <ShopHeader shop={shop} />
          <ShopBody shop={shop} />
        </>
      ) : (
        <ErrorState
          error={new Error('The shop is not reachable right now.')}
          onRetry={() => window.location.reload()}
        />
      )}
    </main>
  );
}

function ShopHeader({ shop }: { shop: PublicShop }) {
  return (
    <header className="flex items-start justify-between gap-4 border-b py-4">
      <div>
        <h1 className="text-2xl font-bold">{shop.name}</h1>
        <p className="text-sm text-muted-foreground">{shop.address}</p>
      </div>
      <Button asChild variant="outline" size="sm">
        <a href={`tel:${shop.phone}`}>
          <Phone /> Call
        </a>
      </Button>
    </header>
  );
}

type Tab = 'items' | 'orders';

/** Anyone can look at the items; ordering and seeing orders need a login. */
function ShopBody({ shop }: { shop: PublicShop }) {
  const { slug } = shop;
  const customer = useCustomer(slug);
  const products = useShopProducts(slug);
  const cart = useCart(slug);
  const [tab, setTab] = useState<Tab>('items');
  const [checkout, setCheckout] = useState(false);

  if (customer.isPending || products.isPending)
    return <Skeleton className="h-64 w-full" aria-label="Loading" />;
  if (customer.isError)
    return <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />;
  if (!products.data)
    return <ErrorState error={products.error} onRetry={() => void products.refetch()} />;

  const onPlaced = (order: CustomerOrder) => {
    toast.success(`Order ${order.orderNo} sent to the shop`);
    cart.clear();
    setCheckout(false);
    setTab('orders');
  };

  if (checkout && customer.data)
    return (
      <Checkout
        slug={slug}
        customer={customer.data}
        products={products.data}
        cart={cart}
        onBack={() => setCheckout(false)}
        onPlaced={onPlaced}
      />
    );
  if (checkout)
    return (
      <div className="grid gap-3">
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => setCheckout(false)}
        >
          <ArrowLeft /> Back to items
        </Button>
        <CustomerLogin slug={slug} />
      </div>
    );

  return (
    <>
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList className="w-full">
          <TabsTrigger value="items">Items</TabsTrigger>
          <TabsTrigger value="orders">My orders</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === 'items' ? (
        <ShopMenu products={products.data} cart={cart} onCheckout={() => setCheckout(true)} />
      ) : customer.data ? (
        <>
          <Greeting slug={slug} customer={customer.data} />
          <CustomerOrders slug={slug} />
        </>
      ) : (
        <CustomerLogin slug={slug} />
      )}
    </>
  );
}

function Greeting({ slug, customer }: { slug: string; customer: CustomerProfile }) {
  const { logout } = useCustomerSession(slug);
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold">My orders</h2>
        <p className="text-sm text-muted-foreground">
          {customer.name ? `${customer.name} · ` : ''}
          {customer.phone}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => logout().catch((err: unknown) => toast.error(errorMessage(err)))}
      >
        <LogOut /> Log out
      </Button>
    </div>
  );
}
