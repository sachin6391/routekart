'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createOrderSchema, orderItemSchema, PAYMENT_MODES } from '@routekart/shared';
import { LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, useWatch, type Control } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateOrder } from '@/hooks/use-orders';
import { formatPaise, rupeesToPaise } from '@/lib/format';
import { coordinateField, toPoint } from '@/lib/forms';

const customerShape = createOrderSchema.shape.customer.shape;

// The shared schema wants prices in paise and a GeoJSON point; people type rupees and lat/lng.
const orderFormSchema = z
  .object({
    customer: z.object({
      name: customerShape.name,
      phone: customerShape.phone,
      address: customerShape.address,
    }),
    latitude: coordinateField('Latitude', -90, 90, false),
    longitude: coordinateField('Longitude', -180, 180, false),
    items: z
      .array(
        z.object({
          name: orderItemSchema.shape.name,
          qty: z
            .number({ invalid_type_error: 'Enter a quantity' })
            .int('Whole numbers only')
            .min(1, 'At least 1'),
          priceRupees: z
            .number({ invalid_type_error: 'Enter a price' })
            .min(0, 'Cannot be negative'),
        }),
      )
      .min(1, 'Add at least one item'),
    paymentMode: createOrderSchema.shape.paymentMode,
  })
  .refine((v) => (v.latitude === '') === (v.longitude === ''), {
    path: ['longitude'],
    message: 'Fill in both latitude and longitude, or neither',
  });

type OrderForm = z.input<typeof orderFormSchema>;
type OrderValues = z.output<typeof orderFormSchema>;

const EMPTY_ITEM = { name: '', qty: 1, priceRupees: Number.NaN };
const PAYMENT_LABEL = { COD: 'Cash on delivery', PREPAID: 'Prepaid' } as const;

function AmountTotal({ control }: { control: Control<OrderForm, unknown, OrderValues> }) {
  const items = useWatch({ control, name: 'items' }) ?? [];
  const paise = items.reduce((sum, i) => {
    const qty = Number(i?.qty);
    const price = Number(i?.priceRupees);
    return Number.isFinite(qty) && Number.isFinite(price) ? sum + qty * rupeesToPaise(price) : sum;
  }, 0);
  return (
    <div className="flex items-center justify-between rounded-md bg-muted/60 px-3 py-2">
      <span className="text-sm text-muted-foreground">Amount (calculated from items)</span>
      <span className="text-lg font-semibold tabular-nums" aria-live="polite">
        {formatPaise(paise)}
      </span>
    </div>
  );
}

function toPayload(v: OrderValues) {
  return createOrderSchema.parse({
    customer: {
      ...v.customer,
      location: v.latitude === '' ? undefined : toPoint(v.latitude, v.longitude),
    },
    items: v.items.map((i) => ({ name: i.name, qty: i.qty, price: rupeesToPaise(i.priceRupees) })),
    paymentMode: v.paymentMode,
  });
}

export function NewOrderDialog({ trigger }: { trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const createOrder = useCreateOrder();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OrderForm, unknown, OrderValues>({
    resolver: zodResolver(orderFormSchema),
    defaultValues: { latitude: '', longitude: '', items: [EMPTY_ITEM], paymentMode: 'COD' },
  });
  const items = useFieldArray({ control, name: 'items' });

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  const onSubmit = (values: OrderValues) => {
    createOrder.mutate(toPayload(values), {
      onSuccess: (order) => {
        toast.success(`Order ${order.orderNo} created`);
        onOpenChange(false);
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus /> New order
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-5">
          <DialogHeader>
            <DialogTitle>New order</DialogTitle>
            <DialogDescription>Order number and amount are filled in for you.</DialogDescription>
          </DialogHeader>

          <fieldset className="grid gap-4">
            <legend className="mb-2 text-sm font-semibold">Customer</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="c-name" label="Name" error={errors.customer?.name?.message}>
                <Input
                  id="c-name"
                  aria-invalid={!!errors.customer?.name}
                  {...register('customer.name')}
                />
              </FormField>
              <FormField id="c-phone" label="Phone" error={errors.customer?.phone?.message}>
                <Input
                  id="c-phone"
                  type="tel"
                  inputMode="tel"
                  aria-invalid={!!errors.customer?.phone}
                  {...register('customer.phone')}
                />
              </FormField>
            </div>
            <FormField id="c-address" label="Address" error={errors.customer?.address?.message}>
              <Input
                id="c-address"
                placeholder="House no., street, area"
                aria-invalid={!!errors.customer?.address}
                {...register('customer.address')}
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="c-lat" label="Latitude (optional)" error={errors.latitude?.message}>
                <Input
                  id="c-lat"
                  inputMode="decimal"
                  placeholder="22.7533"
                  aria-invalid={!!errors.latitude}
                  {...register('latitude')}
                />
              </FormField>
              <FormField id="c-lng" label="Longitude (optional)" error={errors.longitude?.message}>
                <Input
                  id="c-lng"
                  inputMode="decimal"
                  placeholder="75.8937"
                  aria-invalid={!!errors.longitude}
                  {...register('longitude')}
                />
              </FormField>
            </div>
          </fieldset>

          <fieldset className="grid gap-3">
            <legend className="mb-2 text-sm font-semibold">Items</legend>
            <div className="hidden grid-cols-[1fr_5rem_7rem_2.25rem] gap-2 text-xs text-muted-foreground sm:grid">
              <span>Item</span>
              <span>Qty</span>
              <span>Price (₹ each)</span>
              <span />
            </div>
            {items.fields.map((field, index) => {
              const e = errors.items?.[index];
              return (
                <div
                  key={field.id}
                  className="grid grid-cols-[1fr_5rem] gap-2 sm:grid-cols-[1fr_5rem_7rem_2.25rem]"
                >
                  <div className="col-span-2 sm:col-span-1">
                    <Label htmlFor={`item-${index}-name`} className="sr-only">
                      Item {index + 1} name
                    </Label>
                    <Input
                      id={`item-${index}-name`}
                      placeholder="Paracetamol 500mg"
                      aria-invalid={!!e?.name}
                      {...register(`items.${index}.name`)}
                    />
                    {e?.name ? (
                      <p className="mt-1 text-xs text-destructive">{e.name.message}</p>
                    ) : null}
                  </div>
                  <div>
                    <Label htmlFor={`item-${index}-qty`} className="sr-only">
                      Quantity
                    </Label>
                    <Input
                      id={`item-${index}-qty`}
                      type="number"
                      min={1}
                      inputMode="numeric"
                      aria-invalid={!!e?.qty}
                      {...register(`items.${index}.qty`, { valueAsNumber: true })}
                    />
                    {e?.qty ? (
                      <p className="mt-1 text-xs text-destructive">{e.qty.message}</p>
                    ) : null}
                  </div>
                  <div className="flex gap-2 sm:contents">
                    <div className="flex-1">
                      <Label htmlFor={`item-${index}-price`} className="sr-only">
                        Price in rupees
                      </Label>
                      <Input
                        id={`item-${index}-price`}
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        placeholder="₹"
                        aria-invalid={!!e?.priceRupees}
                        {...register(`items.${index}.priceRupees`, { valueAsNumber: true })}
                      />
                      {e?.priceRupees ? (
                        <p className="mt-1 text-xs text-destructive">{e.priceRupees.message}</p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => items.remove(index)}
                      disabled={items.fields.length === 1}
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              );
            })}
            {errors.items?.root?.message ? (
              <p className="text-xs text-destructive">{errors.items.root.message}</p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => items.append(EMPTY_ITEM)}
            >
              <Plus /> Add item
            </Button>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
            <FormField id="payment" label="Payment" error={errors.paymentMode?.message}>
              <Controller
                control={control}
                name="paymentMode"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="payment" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {PAYMENT_LABEL[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <AmountTotal control={control} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createOrder.isPending}>
              {createOrder.isPending ? <LoaderCircle className="animate-spin" /> : null} Create
              order
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
