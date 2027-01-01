'use client';

import type { PublicTracking } from '@routekart/shared';
import { CircleCheck, CircleX, Clock, LinkIcon, Phone, RefreshCw } from 'lucide-react';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TrackingNotFoundError, useTracking } from '@/hooks/use-tracking';
import { formatTime } from '@/lib/format';
import { StatusSteps } from './status-steps';

const TrackMap = dynamic(() => import('./track-map'), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

function lastAt(data: PublicTracking): string | null {
  return data.history.filter((h) => h.status === data.status).at(-1)?.at ?? null;
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border bg-white p-4 shadow-sm">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="space-y-1">
        <p className="text-base font-semibold">{title}</p>
        {children ? <div className="text-sm text-zinc-600">{children}</div> : null}
      </div>
    </div>
  );
}

/** The one line that matters most for the current status. */
function StatusCard({ data }: { data: PublicTracking }) {
  const at = lastAt(data);
  const riderName = data.rider?.firstName ?? 'Your rider';

  switch (data.status) {
    case 'CREATED':
    case 'ASSIGNED':
    case 'PICKED_UP':
      return (
        <Notice
          icon={<Clock className="size-6 text-amber-600" aria-hidden />}
          title="Your order is being prepared"
        >
          {data.status === 'PICKED_UP'
            ? `${riderName} has picked up your order and will leave soon.`
            : `${data.business.name} is getting it ready. You can follow the rider here once it is on the way.`}
        </Notice>
      );
    case 'OUT_FOR_DELIVERY':
      if (!data.riderLocation)
        return (
          <Notice
            icon={<Clock className="size-6 text-amber-600" aria-hidden />}
            title={`Rider ${riderName} is on the way`}
          >
            The live location will show here in a moment.
          </Notice>
        );
      return (
        <div className="rounded-xl border bg-white p-4 shadow-sm" aria-live="polite">
          <p className="text-lg leading-snug font-semibold">
            {data.eta
              ? `Rider ${riderName} is ${data.eta.distanceKm} km away, about ${data.eta.etaMinutes} min`
              : `Rider ${riderName} is on the way`}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Live location · updated {formatTime(data.riderLocation.recordedAt)}
          </p>
        </div>
      );
    case 'DELIVERED':
      return (
        <Notice
          icon={<CircleCheck className="size-6 text-green-600" aria-hidden />}
          title={at ? `Delivered at ${formatTime(at)}` : 'Delivered'}
        >
          Thank you for ordering from {data.business.name}.
        </Notice>
      );
    case 'FAILED':
      return (
        <Notice
          icon={<CircleX className="size-6 text-red-600" aria-hidden />}
          title="Delivery could not be completed"
        >
          Please call {data.business.name} to arrange it again.
        </Notice>
      );
    case 'CANCELLED':
      return (
        <Notice
          icon={<CircleX className="size-6 text-zinc-500" aria-hidden />}
          title="This order was cancelled"
        >
          Please call {data.business.name} if you have any questions.
        </Notice>
      );
  }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-zinc-50">{children}</main>
  );
}

export function InvalidLink() {
  return (
    <Shell>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <LinkIcon className="size-10 text-zinc-400" aria-hidden />
        <h1 className="text-xl font-semibold">This tracking link is not valid</h1>
        <p className="text-sm text-zinc-600">
          Check that you opened the full link from your SMS, or call the shop.
        </p>
      </div>
    </Shell>
  );
}

function Loading() {
  return (
    <Shell>
      <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </Shell>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <Shell>
      <div
        role="alert"
        className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
      >
        <p className="text-lg font-semibold">Could not load your order</p>
        <p className="text-sm text-zinc-600">Check your internet connection and try again.</p>
        <Button variant="outline" size="lg" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      </div>
    </Shell>
  );
}

export function TrackingView({
  token,
  initial,
}: {
  token: string;
  initial: PublicTracking | null;
}) {
  const { data, error, isPending, refetch } = useTracking(token, initial);

  if (error instanceof TrackingNotFoundError) return <InvalidLink />;
  if (!data) return isPending ? <Loading /> : <LoadError onRetry={() => void refetch()} />;

  const showMap = data.status === 'OUT_FOR_DELIVERY' && (data.riderLocation || data.destination);

  return (
    <Shell>
      <header className="space-y-4 border-b bg-white px-4 pt-5 pb-4">
        <div>
          <h1 className="text-xl leading-tight font-bold">{data.business.name}</h1>
          <p className="text-sm text-zinc-500">Order {data.orderNo}</p>
        </div>
        <StatusSteps status={data.status} history={data.history} />
      </header>

      <div className="flex flex-1 flex-col gap-4 p-4">
        <StatusCard data={data} />
        {showMap ? (
          <div className="h-[55dvh] min-h-72 overflow-hidden rounded-xl border shadow-sm">
            <TrackMap rider={data.riderLocation} destination={data.destination} />
          </div>
        ) : null}
        {data.business.phone ? (
          <Button asChild size="lg" className="h-14 text-base">
            <a href={`tel:${data.business.phone}`}>
              <Phone /> Call {data.business.name}
            </a>
          </Button>
        ) : null}
      </div>

      <footer className="px-4 pb-6 text-center text-xs text-zinc-400">Delivery by RouteKart</footer>
    </Shell>
  );
}
