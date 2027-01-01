'use client';

import type { RiderLive, RiderStatus } from '@routekart/shared';
import { Battery, Gauge, MapPinOff } from 'lucide-react';
import { useNow } from '@/hooks/use-live-riders';
import {
  formatAgo,
  formatBattery,
  formatSpeedKmh,
  RIDER_STATUS_COLOR,
  RIDER_STATUS_LABEL,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const ORDER: Record<RiderStatus, number> = { available: 0, busy: 1, offline: 2 };

export function sortRiders(riders: RiderLive[]): RiderLive[] {
  return [...riders].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name),
  );
}

export function RiderList({
  riders,
  selectedId,
  onSelect,
}: {
  riders: RiderLive[];
  selectedId: string | null;
  onSelect: (riderId: string) => void;
}) {
  const now = useNow();
  return (
    <ul className="divide-y" aria-label="Riders">
      {sortRiders(riders).map((rider) => {
        const located = rider.lat !== null && rider.lng !== null;
        return (
          <li key={rider.riderId}>
            <button
              type="button"
              onClick={() => onSelect(rider.riderId)}
              disabled={!located}
              aria-current={rider.riderId === selectedId ? 'true' : undefined}
              className={cn(
                'w-full space-y-1 px-4 py-3 text-left transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent',
                rider.riderId === selectedId && 'bg-muted',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: RIDER_STATUS_COLOR[rider.status] }}
                  aria-hidden
                />
                <span className="truncate font-medium">{rider.name || 'Rider'}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {RIDER_STATUS_LABEL[rider.status]}
                </span>
              </div>
              {located ? (
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 pl-4.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Gauge className="size-3" aria-hidden /> {formatSpeedKmh(rider.speed)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Battery className="size-3" aria-hidden /> {formatBattery(rider.battery)}
                  </span>
                  <span>seen {formatAgo(rider.recordedAt, now)}</span>
                </div>
              ) : (
                <p className="inline-flex items-center gap-1 pl-4.5 text-xs text-muted-foreground">
                  <MapPinOff className="size-3" aria-hidden /> No location yet
                </p>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
