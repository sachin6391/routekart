'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createProductSchema, type Product } from '@routekart/shared';
import { LoaderCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useSaveProduct } from '@/hooks/use-products';
import { rupeesToPaise } from '@/lib/format';

// The API wants paise; people type rupees.
const itemFormSchema = z.object({
  name: createProductSchema.shape.name,
  description: z.string().trim().max(200),
  priceRupees: z
    .number({ invalid_type_error: 'Enter a price' })
    .min(0.01, 'Enter a price')
    .max(1_000_000, 'This price is too high'),
});
type ItemForm = z.infer<typeof itemFormSchema>;

/** Adds an item, or edits `item`. */
export function ItemDialog({
  open,
  item,
  onClose,
}: {
  open: boolean;
  item: Product | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <ItemFields key={item?.id ?? 'new'} item={item} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function ItemFields({ item, onClose }: { item: Product | null; onClose: () => void }) {
  const save = useSaveProduct();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ItemForm>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: {
      name: item?.name ?? '',
      description: item?.description ?? '',
      priceRupees: item ? item.price / 100 : Number.NaN,
    },
  });

  const onSubmit = ({ name, description, priceRupees }: ItemForm) => {
    const input = { name, description, price: rupeesToPaise(priceRupees) };
    save.mutate(item ? { id: item.id, input } : { input }, {
      onSuccess: () => {
        toast.success(item ? 'Item updated' : `${name} added`);
        onClose();
      },
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{item ? 'Edit item' : 'Add item'}</DialogTitle>
        <DialogDescription>
          Customers see this on your page. Orders already placed keep their old price.
        </DialogDescription>
      </DialogHeader>
      <FormField id="item-name" label="Name" error={errors.name?.message}>
        <Input
          id="item-name"
          placeholder="Brown bread"
          aria-invalid={!!errors.name}
          {...register('name')}
        />
      </FormField>
      <FormField
        id="item-description"
        label="Size or note (optional)"
        error={errors.description?.message}
      >
        <Input id="item-description" placeholder="400 g" {...register('description')} />
      </FormField>
      <FormField id="item-price" label="Price (₹)" error={errors.priceRupees?.message}>
        <Input
          id="item-price"
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          aria-invalid={!!errors.priceRupees}
          {...register('priceRupees', { valueAsNumber: true })}
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <LoaderCircle className="animate-spin" /> : null} Save
        </Button>
      </DialogFooter>
    </form>
  );
}
