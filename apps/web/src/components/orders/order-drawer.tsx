'use client';

import { canTransition, isFinalStatus, ORDER_STATUSES, type OrderStatus } from '@routekart/shared';
import { Link2, MapPin, Phone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ErrorState } from '@/components/states';
import { OrderStatusBadge } from '@/components/status-badges';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useChangeOrderStatus, useOrder } from '@/hooks/use-orders';
import { useRiders } from '@/hooks/use-riders';
import { WEB_URL } from '@/lib/env';
import { formatDateTime, formatPaise, ORDER_STATUS_LABEL } from '@/lib/format';
import type { Order, RiderRow } from '@/lib/types';
import { useCurrentUser } from '@/providers/auth-provider';
import { AssignRiderSelect } from './assign-rider-select';
import {
  CustomerOrderBadge,
  FarDeliveryBadge,
  NeedsAssignBadge,
  ProofDetails,
} from './proof-section';
import { SuggestRidersButton } from './suggest-riders';

/** Button text for moving an order to each status. ASSIGNED uses the rider dropdown instead. */
const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CREATED: 'Unassign rider',
  PICKED_UP: 'Mark picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Mark delivered',
  FAILED: 'Mark failed',
  CANCELLED: 'Cancel order',
};

/** Turns statusHistory's `by` (a user id) into a name we can show. */
function useNameForUser(riders: RiderRow[] | undefined) {
  const { user } = useCurrentUser();
  return (userId: string | undefined, byCustomer: boolean): string => {
    if (byCustomer) return 'Customer';
    if (!userId) return 'RouteKart (auto-assign)';
    if (userId === user.id) return `${user.name} (you)`;
    const rider = riders?.find((r) => r.userId === userId);
    if (rider) return `${rider.name ?? 'Rider'} (rider)`;
    return 'Staff member';
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function CancelButton({
  onConfirm,
  disabled,
  orderNo,
}: {
  onConfirm: () => void;
  disabled: boolean;
  orderNo: string;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" disabled={disabled}>
          {ACTION_LABEL.CANCELLED}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel order {orderNo}?</AlertDialogTitle>
          <AlertDialogDescription>
            A cancelled order cannot be changed again. If a rider has it, it is taken off their
            list.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep order</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={onConfirm}
          >
            Yes, cancel it
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function StatusActions({ order }: { order: Order }) {
  const changeStatus = useChangeOrderStatus();
  const [note, setNote] = useState('');

  if (isFinalStatus(order.status)) {
    return (
      <p className="text-sm text-muted-foreground">
        This order is {ORDER_STATUS_LABEL[order.status].toLowerCase()}. It cannot be changed any
        more.
      </p>
    );
  }

  const next = ORDER_STATUSES.filter((to) => canTransition(order.status, to));
  const move = (to: OrderStatus) =>
    changeStatus.mutate(
      { orderId: order.id, input: { to, note: note.trim() || undefined } },
      {
        onSuccess: (o) => {
          toast.success(`${o.orderNo}: ${ORDER_STATUS_LABEL[o.status]}`);
          setNote('');
        },
      },
    );

  return (
    <div className="grid gap-3">
      {next.includes('ASSIGNED') ? (
        <div className="grid gap-1.5">
          <Label>Assign to</Label>
          <div className="flex gap-2">
            <AssignRiderSelect order={order} className="flex-1" />
            <SuggestRidersButton order={order} className="h-9" />
          </div>
        </div>
      ) : null}
      {next.some((s) => s !== 'ASSIGNED') ? (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="status-note">Note (optional)</Label>
            <Textarea
              id="status-note"
              rows={2}
              maxLength={500}
              placeholder="e.g. Customer not answering"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {next
              .filter((to) => to !== 'ASSIGNED')
              .map((to) =>
                to === 'CANCELLED' ? (
                  <CancelButton
                    key={to}
                    orderNo={order.orderNo}
                    disabled={changeStatus.isPending}
                    onConfirm={() => move(to)}
                  />
                ) : (
                  <Button
                    key={to}
                    variant={to === 'FAILED' || to === 'CREATED' ? 'outline' : 'default'}
                    disabled={changeStatus.isPending}
                    onClick={() => move(to)}
                  >
                    {ACTION_LABEL[to]}
                  </Button>
                ),
              )}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** The customer's public tracking link. NEXT_PUBLIC_WEB_URL if set, else this site. */
function trackingLink(token: string): string {
  return `${WEB_URL || window.location.origin}/track/${token}`;
}

function CopyTrackingLink({ token }: { token: string | undefined }) {
  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(trackingLink(token));
      toast.success('Tracking link copied');
    } catch {
      // Clipboard needs https or localhost; show the link so it can be copied by hand.
      toast.message('Copy this tracking link', {
        description: trackingLink(token),
        duration: 15_000,
      });
    }
  };
  return (
    <Button
      variant="outline"
      className="w-fit"
      disabled={!token}
      title={token ? undefined : 'This order was made before tracking links existed'}
      onClick={() => void copy()}
    >
      <Link2 /> Copy tracking link
    </Button>
  );
}

function OrderDetails({ order }: { order: Order }) {
  const riders = useRiders();
  const nameFor = useNameForUser(riders.data);
  const rider = riders.data?.find((r) => r.id === order.riderId);
  const location = order.customer.location?.coordinates;

  return (
    <div className="grid gap-6 px-4 pb-8">
      <Section title="Customer">
        <div className="grid gap-1 text-sm">
          <p className="font-medium">{order.customer.name}</p>
          <a
            href={`tel:${order.customer.phone}`}
            className="flex w-fit items-center gap-1.5 hover:underline"
          >
            <Phone className="size-3.5" aria-hidden /> {order.customer.phone}
          </a>
          <p className="text-muted-foreground">{order.customer.address}</p>
          {location ? (
            <a
              href={`https://www.google.com/maps?q=${location[1]},${location[0]}`}
              target="_blank"
              rel="noreferrer"
              className="flex w-fit items-center gap-1.5 text-xs hover:underline"
            >
              <MapPin className="size-3.5" aria-hidden /> {location[1]}, {location[0]} (open in
              Maps)
            </a>
          ) : null}
          <CopyTrackingLink token={order.trackingToken} />
        </div>
      </Section>

      <Section title="Items">
        <ul className="divide-y rounded-md border text-sm">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-4 px-3 py-2">
              <span>
                {item.name} <span className="text-muted-foreground">× {item.qty}</span>
              </span>
              <span className="tabular-nums">{formatPaise(item.qty * item.price)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-4 bg-muted/50 px-3 py-2 font-semibold">
            <span>Total · {order.paymentMode === 'COD' ? 'Cash on delivery' : 'Prepaid'}</span>
            <span className="tabular-nums">{formatPaise(order.amount)}</span>
          </li>
        </ul>
      </Section>

      <Section title="Rider">
        <p className="text-sm">
          {rider
            ? `${rider.name} · ${rider.phone}`
            : order.riderId
              ? 'Assigned rider'
              : 'Not assigned yet'}
        </p>
      </Section>

      {order.status === 'DELIVERED' ? (
        <Section title="Proof of delivery">
          <ProofDetails order={order} />
        </Section>
      ) : null}

      <Section title="Next step">
        <StatusActions order={order} />
      </Section>

      <Section title="History">
        <ol className="relative ml-2 border-l">
          {order.statusHistory.map((h, i) => (
            <li key={i} className="mb-4 ml-4 last:mb-0">
              <span
                className="absolute -left-1.5 mt-1.5 size-3 rounded-full border-2 border-background bg-foreground/70"
                aria-hidden
              />
              <p className="text-sm font-medium">
                {h.from ? `${ORDER_STATUS_LABEL[h.from]} → ` : ''}
                {ORDER_STATUS_LABEL[h.to]}
              </p>
              <p className="text-xs text-muted-foreground">
                {nameFor(h.by, order.source === 'customer' && !h.from && !h.by)} ·{' '}
                {formatDateTime(h.at)}
              </p>
              {h.note ? <p className="mt-1 text-sm italic">“{h.note}”</p> : null}
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

export function OrderDrawer({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const order = useOrder(orderId);

  return (
    <Sheet open={!!orderId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader className="border-b">
          <SheetTitle className="flex items-center gap-2">
            {order.data ? (
              <>
                {order.data.orderNo} <OrderStatusBadge status={order.data.status} />
                <CustomerOrderBadge order={order.data} />
                <FarDeliveryBadge order={order.data} />
                <NeedsAssignBadge order={order.data} />
              </>
            ) : (
              'Order'
            )}
          </SheetTitle>
          <SheetDescription>
            {order.data ? `Created ${formatDateTime(order.data.createdAt)}` : 'Loading order…'}
          </SheetDescription>
        </SheetHeader>
        {order.isPending ? (
          <div className="grid gap-4 px-4" aria-busy="true">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : order.isError ? (
          <div className="px-4">
            <ErrorState error={order.error} onRetry={() => void order.refetch()} />
          </div>
        ) : (
          <OrderDetails order={order.data} />
        )}
      </SheetContent>
    </Sheet>
  );
}
