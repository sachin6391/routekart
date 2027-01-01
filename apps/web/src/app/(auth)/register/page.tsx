'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createBusinessSchema, passwordSchema, phoneSchema } from '@routekart/shared';
import { LoaderCircle, LocateFixed } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api-error';
import { coordinateField, toPoint } from '@/lib/forms';
import { useAuth } from '@/providers/auth-provider';

const businessShape = createBusinessSchema.shape.business.shape;
const ownerShape = createBusinessSchema.shape.owner.shape;

// Flat form fields built from the shared schema; turned into CreateBusinessInput on submit.
const registerFormSchema = z
  .object({
    businessName: businessShape.name,
    businessPhone: phoneSchema,
    address: businessShape.address,
    latitude: coordinateField('Latitude', -90, 90, true),
    longitude: coordinateField('Longitude', -180, 180, true),
    ownerName: ownerShape.name,
    ownerPhone: phoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

type RegisterForm = z.input<typeof registerFormSchema>;
type RegisterValues = z.output<typeof registerFormSchema>;

export default function RegisterPage() {
  const { register: registerBusiness } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm, unknown, RegisterValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { latitude: '', longitude: '' },
  });

  const fillMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('This browser cannot share its location. Type the coordinates instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue('latitude', pos.coords.latitude.toFixed(6), { shouldValidate: true });
        setValue('longitude', pos.coords.longitude.toFixed(6), { shouldValidate: true });
        setLocating(false);
      },
      () => {
        toast.error('Could not get your location. Allow location access or type the coordinates.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const onSubmit = async (v: RegisterValues) => {
    setFormError(null);
    try {
      const input = createBusinessSchema.parse({
        business: {
          name: v.businessName,
          phone: v.businessPhone,
          address: v.address,
          location: toPoint(v.latitude, v.longitude),
        },
        owner: { name: v.ownerName, phone: v.ownerPhone, password: v.password },
      });
      await registerBusiness(input);
      toast.success('Welcome to RouteKart!');
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle className="text-xl">Register your business</CardTitle>
        <CardDescription>Create your shop and your owner account.</CardDescription>
      </CardHeader>
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <CardContent className="grid gap-6">
          {formError ? (
            <p
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {formError}
            </p>
          ) : null}

          <fieldset className="grid gap-4">
            <legend className="mb-2 text-sm font-semibold">Shop</legend>
            <FormField id="businessName" label="Shop name" error={errors.businessName?.message}>
              <Input
                id="businessName"
                placeholder="Sharma Medical Store"
                aria-invalid={!!errors.businessName}
                {...register('businessName')}
              />
            </FormField>
            <FormField id="businessPhone" label="Shop phone" error={errors.businessPhone?.message}>
              <Input
                id="businessPhone"
                type="tel"
                inputMode="tel"
                aria-invalid={!!errors.businessPhone}
                {...register('businessPhone')}
              />
            </FormField>
            <FormField id="address" label="Address" error={errors.address?.message}>
              <Input
                id="address"
                placeholder="Shop no. 4, MG Road, Indore"
                aria-invalid={!!errors.address}
                {...register('address')}
              />
            </FormField>
            <div className="grid gap-2">
              <div className="grid grid-cols-2 gap-3">
                <FormField id="latitude" label="Latitude" error={errors.latitude?.message}>
                  <Input
                    id="latitude"
                    inputMode="decimal"
                    placeholder="22.7196"
                    aria-invalid={!!errors.latitude}
                    {...register('latitude')}
                  />
                </FormField>
                <FormField id="longitude" label="Longitude" error={errors.longitude?.message}>
                  <Input
                    id="longitude"
                    inputMode="decimal"
                    placeholder="75.8577"
                    aria-invalid={!!errors.longitude}
                    {...register('longitude')}
                  />
                </FormField>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={fillMyLocation}
                disabled={locating}
              >
                {locating ? <LoaderCircle className="animate-spin" /> : <LocateFixed />} Use my
                current location
              </Button>
            </div>
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-2 text-sm font-semibold">Owner account</legend>
            <FormField id="ownerName" label="Your name" error={errors.ownerName?.message}>
              <Input
                id="ownerName"
                autoComplete="name"
                aria-invalid={!!errors.ownerName}
                {...register('ownerName')}
              />
            </FormField>
            <FormField
              id="ownerPhone"
              label="Your phone (used to log in)"
              error={errors.ownerPhone?.message}
            >
              <Input
                id="ownerPhone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-invalid={!!errors.ownerPhone}
                {...register('ownerPhone')}
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="password"
                label="Password"
                error={errors.password?.message}
                hint="At least 8 characters"
              >
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!errors.password}
                  {...register('password')}
                />
              </FormField>
              <FormField
                id="confirmPassword"
                label="Confirm password"
                error={errors.confirmPassword?.message}
              >
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={!!errors.confirmPassword}
                  {...register('confirmPassword')}
                />
              </FormField>
            </div>
          </fieldset>
        </CardContent>
        <CardFooter className="mt-6 flex-col gap-3">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="animate-spin" /> : null} Create business
          </Button>
          <p className="text-sm text-muted-foreground">
            Already registered?{' '}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Log in
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
