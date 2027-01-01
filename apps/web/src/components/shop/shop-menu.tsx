'use client';

import { MAX_QTY_PER_ITEM, type PublicProduct } from '@routekart/shared';
import { Minus, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cartSummary, type Cart } from '@/hooks/use-cart';
import { formatPaise } from '@/lib/format';

/** A search box is only worth the space on longer lists. */
const SEARCH_FROM = 8;

export function ShopMenu({
  products,
  cart,
  onCheckout,
}: {
  products: PublicProduct[];
  cart: Cart;
  onCheckout: () => void;
}) {
  const [search, setSearch] = useState('');
  const text = search.trim().toLowerCase();
  const shown = products.filter((p) =>
    `${p.name} ${p.description ?? ''}`.toLowerCase().includes(text),
  );
  const { count, amount } = cartSummary(products, cart);

  if (products.length === 0)
    return (
      <EmptyState
        title="No items to order yet"
        description="Call the shop to place an order. You can track it under My orders."
      />
    );

  return (
    <div className="space-y-4">
      {products.length >= SEARCH_FROM ? (
        <div className="relative">
          <Search
            className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search items"
            placeholder="Search items"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      ) : null}
      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No items match.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {shown.map((product) => (
            <li key={product.id} className="flex items-center justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="font-medium break-words">{product.name}</p>
                {product.description ? (
                  <p className="text-xs text-muted-foreground">{product.description}</p>
                ) : null}
                <p className="text-sm tabular-nums">{formatPaise(product.price)}</p>
              </div>
              <QtyControl product={product} cart={cart} />
            </li>
          ))}
        </ul>
      )}
      {count > 0 ? (
        <div className="sticky bottom-0 -mx-4 border-t bg-background p-4">
          <Button size="lg" className="w-full justify-between" onClick={onCheckout}>
            <span>
              {count} item{count === 1 ? '' : 's'} · {formatPaise(amount)}
            </span>
            <span>Continue</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function QtyControl({ product, cart }: { product: PublicProduct; cart: Cart }) {
  const qty = cart.quantities[product.id] ?? 0;
  if (qty === 0)
    return (
      <Button
        variant="outline"
        className="shrink-0"
        aria-label={`Add ${product.name}`}
        onClick={() => cart.setQty(product.id, 1)}
      >
        <Plus /> Add
      </Button>
    );
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={`One less ${product.name}`}
        onClick={() => cart.setQty(product.id, qty - 1)}
      >
        <Minus />
      </Button>
      <span className="w-8 text-center font-medium tabular-nums" aria-live="polite">
        {qty}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={`One more ${product.name}`}
        disabled={qty >= MAX_QTY_PER_ITEM}
        onClick={() => cart.setQty(product.id, qty + 1)}
      >
        <Plus />
      </Button>
    </div>
  );
}
