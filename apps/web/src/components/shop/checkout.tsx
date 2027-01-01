'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  placeOrderSchema,
  type CustomerOrder,
  type CustomerProfile,
  type PublicProduct,
} from '@routekart/shared';
import { ArrowLeft, LoaderCircle, MapPin } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cartSummary, type Cart } from '@/hooks/use-cart';
import { usePlaceOrder } from '@/hooks/use-customer';
import { errorMessage } from '@/lib/api-error';
import { formatPaise } from '@/lib/format';
import { FormError } from './form-error';
import { QtyControl } from './shop-menu';

const addressFormSchema = placeOrderSchema.pick({ name: true, address: true });
type AddressForm = z.infer<typeof addressFormSchema>;
type Point = NonNullable<z.infer<typeof placeOrderSchema>['location']>;

/** Not crypto.randomUUID: that is missing when the page is opened over plain http. */
const newRequestId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

interface CheckoutProps {
  slug: string;
  customer: CustomerProfile;
  products: PublicProduct[];
  cart: Cart;
  onBack: () => void;
  onPlaced: (order: CustomerOrder) => void;
}

export function Checkout({ slug, customer, products, cart, onBack, onPlaced }: CheckoutProps) {
  const placeOrder = usePlaceOrder(slug);
  // One id per checkout: pressing the button again after a lost answer cannot order twice.
  const [requestId] = useState(newRequestId);
  const [location, setLocation] = useState<Point>();
  const { lines, amount } = cartSummary(products, cart);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AddressForm>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: { name: customer.name ?? '', address: customer.address ?? '' },
  });

  const onSubmit = (values: AddressForm) =>
    placeOrder.mutate(
      {
        ...values,
        requestId,
        location,
        items: lines.map(({ product, qty }) => ({ productId: product.id, qty })),
        expectedAmount: amount,
      },
      { onSuccess: onPlaced },
    );

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-5">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Back to items"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <h2 className="text-lg font-semibold">Your order</h2>
      </div>

      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">Your cart is empty. Go back to add items.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {lines.map(({ product, qty }) => (
            <li key={product.id} className="flex items-center justify-between gap-4 p-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium break-words">{product.name}</p>
                <p className="tabular-nums">{formatPaise(product.price * qty)}</p>
              </div>
              <QtyControl product={product} cart={cart} />
            </li>
          ))}
          <li className="flex justify-between bg-muted/50 p-3 font-semibold">
            <span>Total · Cash on delivery</span>
            <span className="tabular-nums">{formatPaise(amount)}</span>
          </li>
        </ul>
      )}

      <FormField id="order-name" label="Name" error={errors.name?.message}>
        <Input
          id="order-name"
          autoComplete="name"
          aria-invalid={!!errors.name}
          {...register('name')}
        />
      </FormField>
      <FormField id="order-address" label="Delivery address" error={errors.address?.message}>
        <Textarea
          id="order-address"
          rows={2}
          autoComplete="street-address"
          placeholder="House no., street, area"
          aria-invalid={!!errors.address}
          {...register('address')}
        />
      </FormField>
      <LocationButton location={location} onChange={setLocation} />
      <p className="text-sm text-muted-foreground">
        The shop will call {customer.phone} if they need anything.
      </p>

      <FormError message={placeOrder.isError ? errorMessage(placeOrder.error) : null} />
      <Button type="submit" size="lg" disabled={placeOrder.isPending || lines.length === 0}>
        {placeOrder.isPending ? <LoaderCircle className="animate-spin" /> : null}
        Place order · {formatPaise(amount)}
      </Button>
    </form>
  );
}

/** Optional: a map pin helps the rider, but an address is enough. */
function LocationButton({
  location,
  onChange,
}: {
  location: Point | undefined;
  onChange: (point: Point | undefined) => void;
}) {
  const [state, setState] = useState<'idle' | 'finding' | 'failed'>('idle');

  const find = () => {
    if (!navigator.geolocation) return setState('failed');
    setState('finding');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        onChange({ type: 'Point', coordinates: [coords.longitude, coords.latitude] });
        setState('idle');
      },
      () => setState('failed'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  if (location)
    return (
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 text-green-700">
          <MapPin className="size-4" aria-hidden /> Your location is added
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>
          Remove
        </Button>
      </div>
    );
  return (
    <div className="grid gap-1.5">
      <Button type="button" variant="outline" disabled={state === 'finding'} onClick={find}>
        {state === 'finding' ? <LoaderCircle className="animate-spin" /> : <MapPin />}
        Add my current location (optional)
      </Button>
      <p className="text-xs text-muted-foreground">
        {state === 'failed'
          ? 'Could not get your location. You can order without it.'
          : 'Only if you are at the delivery address now. It helps the rider find you.'}
      </p>
    </div>
  );
}
