'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { updateRiderSchema } from '@routekart/shared';
import { LoaderCircle } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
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
import { useUpdateRider } from '@/hooks/use-riders';
import { optionalNumber } from '@/lib/forms';
import type { RiderRow } from '@/lib/types';

type EditForm = z.input<typeof updateRiderSchema>;
type EditValues = z.output<typeof updateRiderSchema>;

export function EditRiderDialog({
  rider,
  onClose,
}: {
  rider: RiderRow | null;
  onClose: () => void;
}) {
  const updateRider = useUpdateRider();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EditForm, unknown, EditValues>({ resolver: zodResolver(updateRiderSchema) });

  useEffect(() => {
    if (rider)
      reset({ name: rider.name ?? '', vehicle: rider.vehicle ?? '', maxOrders: rider.maxOrders });
  }, [rider, reset]);

  const onSubmit = (input: EditValues) => {
    if (!rider) return;
    updateRider.mutate(
      { id: rider.id, input },
      {
        onSuccess: () => {
          toast.success('Rider updated');
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open={!!rider} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Edit rider</DialogTitle>
            <DialogDescription>
              Phone number: {rider?.phone}. It is their login, so it cannot be changed here.
            </DialogDescription>
          </DialogHeader>
          <FormField id="edit-name" label="Name" error={errors.name?.message}>
            <Input id="edit-name" aria-invalid={!!errors.name} {...register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="edit-vehicle" label="Vehicle" error={errors.vehicle?.message}>
              <Input id="edit-vehicle" {...register('vehicle')} />
            </FormField>
            <FormField id="edit-max" label="Max orders at once" error={errors.maxOrders?.message}>
              <Input
                id="edit-max"
                type="number"
                min={1}
                max={50}
                aria-invalid={!!errors.maxOrders}
                {...register('maxOrders', { setValueAs: optionalNumber })}
              />
            </FormField>
          </div>
          {errors.root?.message ? (
            <p className="text-sm text-destructive">{errors.root.message}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateRider.isPending}>
              {updateRider.isPending ? <LoaderCircle className="animate-spin" /> : null} Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
