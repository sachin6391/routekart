'use client';

import type { RiderRoute } from '@routekart/shared';
import { Route as RouteIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

interface RouteSummaryProps {
  riderName: string;
  route: RiderRoute | undefined;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  onClose: () => void;
}

/** Total km and time of the selected rider's route, and the stops in order. */
export function RouteSummary({
  riderName,
  route,
  isPending,
  isError,
  onRetry,
  onClose,
}: RouteSummaryProps) {
  return (
    <section className="border-b px-4 py-3 text-sm" aria-label={`Route of ${riderName}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 font-medium">
          <RouteIcon className="size-4" aria-hidden /> Route · {riderName}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={onClose}
          aria-label="Hide route"
        >
          <X />
        </Button>
      </div>
      {isPending ? (
        <Skeleton className="mt-2 h-10 w-full" />
      ) : isError || !route ? (
        <p className="mt-2 text-destructive">
          Could not load the route.{' '}
          <button type="button" className="underline" onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : route.stops.length === 0 ? (
        <p className="mt-2 text-muted-foreground">No active orders.</p>
      ) : (
        <>
          <p className="mt-1 text-muted-foreground">
            {route.stops.length} stop{route.stops.length === 1 ? '' : 's'} ·{' '}
            <span className="font-medium text-foreground">{route.totalDistanceKm} km</span> · ~
            <span className="font-medium text-foreground">{route.totalMinutes} min</span>
            {route.distanceSource === 'estimate' ? ' (estimated)' : ''} · from{' '}
            {route.start.kind === 'shop' ? 'the shop' : 'the rider'}
          </p>
          <ol className="mt-2 grid gap-1">
            {route.stops.map((s) => (
              <li key={s.orderId} className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <span className="flex size-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                    {s.seq}
                  </span>
                  {s.orderNo}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {s.etaMinutes !== null ? `~${s.etaMinutes} min` : 'no pin'}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
