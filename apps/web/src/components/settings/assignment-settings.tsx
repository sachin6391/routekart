'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  AUTO_ASSIGN_MODES,
  DEFAULT_BUSINESS_SETTINGS,
  updateSettingsSchema,
  type AutoAssignMode,
} from '@routekart/shared';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUpdateSettings } from '@/hooks/use-assignment';
import { optionalNumber } from '@/lib/forms';
import { useCurrentUser } from '@/providers/auth-provider';

type SettingsForm = z.input<typeof updateSettingsSchema>;
type SettingsValues = z.output<typeof updateSettingsSchema>;

const MODE_LABEL: Record<AutoAssignMode, { label: string; hint: string }> = {
  off: { label: 'Off', hint: 'You assign every order yourself.' },
  suggest: {
    label: 'Suggest',
    hint: 'You assign, with the best 3 riders shown ("Suggest rider").',
  },
  auto: {
    label: 'Auto',
    hint: 'New orders go to the best rider at once. If none is free, RouteKart tries every 2 minutes for 10 minutes, then marks the order "Needs manual assign".',
  },
};

/** Auto-assign mode, search radius and load weight. Only the owner may change them. */
export function AssignmentSettings() {
  const { user, business } = useCurrentUser();
  const settings = { ...DEFAULT_BUSINESS_SETTINGS, ...business.settings };
  const isOwner = user.role === 'owner';
  const update = useUpdateSettings();
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors, isDirty },
    reset,
  } = useForm<SettingsForm, unknown, SettingsValues>({
    resolver: zodResolver(updateSettingsSchema),
    defaultValues: {
      autoAssign: settings.autoAssign,
      assignRadiusKm: settings.assignRadiusKm,
      loadWeight: settings.loadWeight,
    },
  });
  const mode = watch('autoAssign') ?? settings.autoAssign;

  const onSubmit = (input: SettingsValues) =>
    update.mutate(input, {
      onSuccess: (b) => {
        toast.success('Settings saved');
        reset({
          autoAssign: b.settings?.autoAssign,
          assignRadiusKm: b.settings?.assignRadiusKm,
          loadWeight: b.settings?.loadWeight,
        });
      },
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rider assignment</CardTitle>
        <CardDescription>
          How orders find a rider. A rider&apos;s score is their distance to the shop in km plus the
          load weight for each order they already carry. The lowest score wins.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
          <FormField
            id="auto-assign"
            label="Auto assign"
            error={errors.autoAssign?.message}
            hint={MODE_LABEL[mode].hint}
          >
            <Controller
              control={control}
              name="autoAssign"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={!isOwner}>
                  <SelectTrigger id="auto-assign" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUTO_ASSIGN_MODES.map((m) => (
                      <SelectItem key={m} value={m}>
                        {MODE_LABEL[m].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="assign-radius"
              label="Search radius (km)"
              error={errors.assignRadiusKm?.message}
              hint="Riders farther than this from the shop are not suggested."
            >
              <Input
                id="assign-radius"
                type="number"
                step="0.5"
                min={0.5}
                disabled={!isOwner}
                aria-invalid={!!errors.assignRadiusKm}
                {...register('assignRadiusKm', { setValueAs: optionalNumber })}
              />
            </FormField>
            <FormField
              id="load-weight"
              label="Load weight"
              error={errors.loadWeight?.message}
              hint="1 order counts like this many extra km."
            >
              <Input
                id="load-weight"
                type="number"
                step="0.5"
                min={0}
                disabled={!isOwner}
                aria-invalid={!!errors.loadWeight}
                {...register('loadWeight', { setValueAs: optionalNumber })}
              />
            </FormField>
          </div>
          {isOwner ? (
            <Button type="submit" className="w-fit" disabled={!isDirty || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save'}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Only the shop owner can change these.</p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
