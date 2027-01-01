'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  LOGIN_OTP_LENGTH,
  LOGIN_OTP_RESEND_SECONDS,
  requestLoginOtpSchema,
  verifyLoginOtpSchema,
  type OtpChannel,
  type RequestLoginOtpInput,
} from '@routekart/shared';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useCustomerSession } from '@/hooks/use-customer';
import { errorMessage } from '@/lib/api-error';
import { FormError } from './form-error';

/** Two steps: phone number, then the OTP from the SMS. */
export function CustomerLogin({ slug }: { slug: string }) {
  const [sent, setSent] = useState<{ phone: string; channel: OtpChannel } | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{sent ? 'Enter the OTP' : 'Log in'}</CardTitle>
        <CardDescription>
          {sent
            ? `We sent a ${LOGIN_OTP_LENGTH}-digit OTP to ${sent.phone} ${sent.channel === 'whatsapp' ? 'on WhatsApp' : 'by SMS'}.`
            : 'Use the phone number you order with. We will send you an OTP.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sent ? (
          <OtpStep slug={slug} phone={sent.phone} onBack={() => setSent(null)} />
        ) : (
          <PhoneStep slug={slug} onSent={(phone, channel) => setSent({ phone, channel })} />
        )}
      </CardContent>
    </Card>
  );
}

function PhoneStep({
  slug,
  onSent,
}: {
  slug: string;
  onSent: (phone: string, channel: OtpChannel) => void;
}) {
  const { requestOtp } = useCustomerSession(slug);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(requestLoginOtpSchema), defaultValues: { phone: '' } });

  const onSubmit = async (values: RequestLoginOtpInput) => {
    setError(null);
    try {
      const { channel } = await requestOtp(values);
      onSent(values.phone, channel);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
      <FormError message={error} />
      <FormField id="phone" label="Phone number" error={errors.phone?.message}>
        <Input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-invalid={!!errors.phone}
          {...register('phone')}
        />
      </FormField>
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" /> : null} Send OTP
      </Button>
    </form>
  );
}

/** Seconds left until another OTP may be asked for. */
function useCountdown(from: number): [number, () => void] {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, () => setLeft(from)];
}

function OtpStep({ slug, phone, onBack }: { slug: string; phone: string; onBack: () => void }) {
  const { requestOtp, verifyOtp } = useCustomerSession(slug);
  const [error, setError] = useState<string | null>(null);
  const [wait, restartWait] = useCountdown(LOGIN_OTP_RESEND_SECONDS);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(verifyLoginOtpSchema), defaultValues: { phone, otp: '' } });

  const attempt = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const resend = () =>
    attempt(async () => {
      await requestOtp({ phone });
      reset();
      restartWait();
    });

  return (
    <form
      onSubmit={handleSubmit((values) => attempt(() => verifyOtp(values)))}
      noValidate
      className="grid gap-4"
    >
      <FormError message={error} />
      <FormField id="otp" label="OTP" error={errors.otp?.message}>
        <Input
          id="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={LOGIN_OTP_LENGTH}
          className="text-center text-2xl tracking-[0.4em]"
          aria-invalid={!!errors.otp}
          {...register('otp')}
        />
      </FormField>
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" /> : null} Log in
      </Button>
      <div className="flex justify-between">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          Change number
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={wait > 0 || isSubmitting}
          onClick={() => void resend()}
        >
          {wait > 0 ? `Send again in ${wait} s` : 'Send OTP again'}
        </Button>
      </div>
    </form>
  );
}
