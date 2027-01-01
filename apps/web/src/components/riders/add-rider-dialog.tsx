'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createRiderSchema } from '@routekart/shared';
import { Check, Copy, LoaderCircle, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCreateRider } from '@/hooks/use-riders';
import { optionalNumber, optionalText } from '@/lib/forms';

type RiderForm = z.input<typeof createRiderSchema>;
type RiderValues = z.output<typeof createRiderSchema>;

interface Created {
  name: string;
  phone: string;
  temporaryPassword: string;
}

function TemporaryPassword({ created, onDone }: { created: Created; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.temporaryPassword);
      setCopied(true);
      toast.success('Password copied');
    } catch {
      toast.error('Could not copy. Select the password and copy it by hand.');
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{created.name} is added</DialogTitle>
        <DialogDescription>
          Give the rider this temporary password. They log in with their phone ({created.phone}) and
          this password. <strong className="text-foreground">It is shown only once.</strong>
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-2 rounded-md border bg-muted/50 p-3">
        <code
          className="flex-1 font-mono text-lg tracking-wider select-all"
          aria-label="Temporary password"
        >
          {created.temporaryPassword}
        </code>
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </>
  );
}

export function AddRiderDialog({ trigger }: { trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const createRider = useCreateRider();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RiderForm, unknown, RiderValues>({ resolver: zodResolver(createRiderSchema) });

  const onOpenChange = (next: boolean) => {
    // Closing while the password is on screen is the "done" moment: never show it again.
    setOpen(next);
    if (!next) {
      setCreated(null);
      reset();
    }
  };

  const onSubmit = (values: RiderValues) => {
    createRider.mutate(values, {
      onSuccess: (res) =>
        setCreated({
          name: values.name,
          phone: values.phone,
          temporaryPassword: res.temporaryPassword,
        }),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus /> Add rider
          </Button>
        )}
      </DialogTrigger>
      <DialogContent onInteractOutside={(e) => created && e.preventDefault()}>
        {created ? (
          <TemporaryPassword created={created} onDone={() => onOpenChange(false)} />
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Add rider</DialogTitle>
              <DialogDescription>
                We will create a login for the rider with a temporary password.
              </DialogDescription>
            </DialogHeader>
            <FormField id="rider-name" label="Name" error={errors.name?.message}>
              <Input id="rider-name" aria-invalid={!!errors.name} {...register('name')} />
            </FormField>
            <FormField id="rider-phone" label="Phone" error={errors.phone?.message}>
              <Input
                id="rider-phone"
                type="tel"
                inputMode="tel"
                aria-invalid={!!errors.phone}
                {...register('phone')}
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="rider-vehicle"
                label="Vehicle (optional)"
                error={errors.vehicle?.message}
              >
                <Input
                  id="rider-vehicle"
                  placeholder="Bike MP09 AB 1234"
                  {...register('vehicle', { setValueAs: optionalText })}
                />
              </FormField>
              <FormField
                id="rider-max"
                label="Max orders at once"
                error={errors.maxOrders?.message}
                hint="Default 5"
              >
                <Input
                  id="rider-max"
                  type="number"
                  min={1}
                  max={50}
                  inputMode="numeric"
                  aria-invalid={!!errors.maxOrders}
                  {...register('maxOrders', { setValueAs: optionalNumber })}
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={createRider.isPending}>
                {createRider.isPending ? <LoaderCircle className="animate-spin" /> : null} Add rider
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
