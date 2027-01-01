'use client';

import { Bike, MapPin } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { ConnectionBadge } from '@/components/map/connection-badge';
import { RiderList } from '@/components/map/rider-list';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { RouteSummary } from '@/components/map/route-summary';
import { useRiderRoute } from '@/hooks/use-assignment';
import { useLiveRiders } from '@/hooks/use-live-riders';
import { useCurrentUser } from '@/providers/auth-provider';

// Leaflet touches `window`, so the map renders in the browser only.
const LiveMap = dynamic(() => import('@/components/map/live-map'), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

const MAP_HEIGHT = 'h-[calc(100dvh-13rem)] min-h-[420px]';

function MapSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]" aria-busy="true" aria-label="Loading map">
      <Skeleton className={MAP_HEIGHT} />
      <div className="space-y-3 rounded-lg border p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

export default function MapPage() {
  const { business } = useCurrentUser();
  const { data: riders, isPending, isError, error, refetch } = useLiveRiders();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const route = useRiderRoute(selectedId);

  const [lng, lat] = business.location.coordinates;
  const shop = { name: business.name, lat, lng };
  const select = (riderId: string) => {
    setSelectedId(riderId);
    setFocusKey((k) => k + 1);
  };

  const header = (
    <PageHeader
      title="Live map"
      description="Where your riders are right now."
      actions={<ConnectionBadge />}
    />
  );

  if (isPending) {
    return (
      <>
        {header}
        <MapSkeleton />
      </>
    );
  }
  if (isError) {
    return (
      <>
        {header}
        <ErrorState error={error} onRetry={() => void refetch()} />
      </>
    );
  }
  if (riders.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          title="No riders yet"
          description="Add a rider; when they start duty in the rider app, they show up here."
          action={
            <Button asChild size="sm">
              <Link href="/riders">
                <Bike /> Go to riders
              </Link>
            </Button>
          }
        />
      </>
    );
  }

  const located = riders.filter((r) => r.lat !== null).length;
  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className={`relative overflow-hidden rounded-lg border ${MAP_HEIGHT}`}>
          <LiveMap
            riders={riders}
            shop={shop}
            selectedId={selectedId}
            focusKey={focusKey}
            onSelect={select}
            route={route.data ?? null}
          />
          {located === 0 ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[1000] flex justify-center px-4">
              <p className="inline-flex items-center gap-2 rounded-md border bg-background/95 px-3 py-2 text-sm shadow">
                <MapPin className="size-4" aria-hidden /> No rider has shared a location yet.
              </p>
            </div>
          ) : null}
        </div>
        <aside className="overflow-hidden rounded-lg border lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto">
          {selectedId ? (
            <RouteSummary
              riderName={riders.find((r) => r.riderId === selectedId)?.name || 'Rider'}
              route={route.data}
              isPending={route.isPending}
              isError={route.isError}
              onRetry={() => void route.refetch()}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
          <div className="border-b px-4 py-3 text-sm font-medium">
            Riders <span className="text-muted-foreground">({riders.length})</span>
            <span className="ml-1 font-normal text-muted-foreground">
              · pick one to see their route
            </span>
          </div>
          <RiderList riders={riders} selectedId={selectedId} onSelect={select} />
        </aside>
      </div>
    </>
  );
}
