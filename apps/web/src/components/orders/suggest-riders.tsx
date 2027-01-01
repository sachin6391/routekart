'use client';

import type { RiderSuggestion } from '@routekart/shared';
import { Sparkles, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAutoAssign, useSuggestRiders } from '@/hooks/use-assignment';
import { useAssignOrder } from '@/hooks/use-orders';
import type { Order } from '@/lib/types';

function SuggestionRow({
  s,
  rank,
  busy,
  onAssign,
}: {
  s: RiderSuggestion;
  rank: number;
  busy: boolean;
  onAssign: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">
          {rank}
        </span>
        <div className="min-w-0">
          <p className="truncate font-medium">{s.name}</p>
          <p className="text-xs text-muted-foreground">
            {s.distanceKm} km from shop · ~{s.minutes} min · {s.activeOrders}/{s.maxOrders} orders
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="text-xs text-muted-foreground tabular-nums" title="Lower is better">
          score {s.score}
        </span>
        <Button size="sm" disabled={busy} onClick={onAssign}>
          Assign
        </Button>
      </div>
    </li>
  );
}

function Suggestions({ order, onDone }: { order: Order; onDone: () => void }) {
  const suggestions = useSuggestRiders(order.id, true);
  const assign = useAssignOrder();
  const auto = useAutoAssign();
  const busy = assign.isPending || auto.isPending;

  const pick = (s: RiderSuggestion) =>
    assign.mutate(
      { orderId: order.id, riderId: s.riderId },
      {
        onSuccess: () => {
          toast.success(`${order.orderNo} assigned to ${s.name}`);
          onDone();
        },
      },
    );
  const best = () =>
    auto.mutate(order.id, {
      onSuccess: ({ rider }) => {
        toast.success(`${order.orderNo} assigned to ${rider.name}`);
        onDone();
      },
    });

  if (suggestions.isPending)
    return (
      <div className="grid gap-2" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  if (suggestions.isError)
    return <ErrorState error={suggestions.error} onRetry={() => void suggestions.refetch()} />;
  if (suggestions.data.length === 0)
    return (
      <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
        No rider is on duty near the shop with a free slot right now. Riders show up here when they
        start duty in the app and send their location.
      </p>
    );
  return (
    <div className="grid gap-3">
      <ol className="grid gap-2">
        {suggestions.data.map((s, i) => (
          <SuggestionRow key={s.riderId} s={s} rank={i + 1} busy={busy} onAssign={() => pick(s)} />
        ))}
      </ol>
      <Button variant="outline" disabled={busy} onClick={best}>
        <Zap /> Assign the best rider
      </Button>
    </div>
  );
}

/**
 * "Suggest rider": the best 3 on-duty riders near the shop, ranked by distance and how many
 * orders they already have, and one click to assign.
 */
export function SuggestRidersButton({ order, className }: { order: Order; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className={className}>
          <Sparkles /> Suggest rider
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Best riders for {order.orderNo}</DialogTitle>
          <DialogDescription>
            Score = km from the shop + load weight × active orders. Lower is better.
          </DialogDescription>
        </DialogHeader>
        {open ? <Suggestions order={order} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
