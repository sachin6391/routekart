'use client';

import { MAX_QTY_PER_ITEM, type PublicProduct } from '@routekart/shared';
import { useState } from 'react';
import { z } from 'zod';

/** productId → quantity. Names and prices always come from the shop, never from here. */
const cartSchema = z.record(z.number().int().min(1).max(MAX_QTY_PER_ITEM));
type Quantities = z.infer<typeof cartSchema>;

const storageKey = (slug: string): string => `rk_cart:${slug}`;

function load(slug: string): Quantities {
  if (typeof window === 'undefined') return {};
  try {
    return cartSchema.parse(JSON.parse(window.localStorage.getItem(storageKey(slug)) ?? '{}'));
  } catch {
    return {}; // blocked storage or damaged data: start empty
  }
}

function save(slug: string, quantities: Quantities): void {
  try {
    window.localStorage.setItem(storageKey(slug), JSON.stringify(quantities));
  } catch {
    // The cart still works until the page is closed.
  }
}

export interface Cart {
  quantities: Quantities;
  setQty: (productId: string, qty: number) => void;
  clear: () => void;
}

/** The cart for one shop, kept on this device. Use it only in parts that render in the browser. */
export function useCart(slug: string): Cart {
  const [quantities, setQuantities] = useState(() => load(slug));
  const update = (next: Quantities) => {
    setQuantities(next);
    save(slug, next);
  };
  return {
    quantities,
    setQty: (productId, qty) => {
      const next = { ...quantities, [productId]: Math.min(qty, MAX_QTY_PER_ITEM) };
      update(Object.fromEntries(Object.entries(next).filter(([, n]) => n > 0)));
    },
    clear: () => update({}),
  };
}

/** What is in the cart and still sold, with the total in paise. */
export function cartSummary(products: PublicProduct[], { quantities }: Cart) {
  const lines = products.flatMap((product) => {
    const qty = quantities[product.id];
    return qty ? [{ product, qty }] : [];
  });
  return {
    lines,
    count: lines.reduce((sum, l) => sum + l.qty, 0),
    amount: lines.reduce((sum, l) => sum + l.qty * l.product.price, 0),
  };
}
