'use client';

import { isFinalStatus, type CustomerOrder } from '@routekart/shared';
import { MapPin } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState, ErrorState } from '@/components/states';
import { OrderStatusBadge } from '@/components/status-badges';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useCustomerOrders } from '@/hooks/use-customer';
import { formatDateTime, formatPaise } from '@/lib/format';

export function CustomerOrders({ slug }: { slug: string }) {
  const [page, setPage] = useState(1);
  const orders = useCustomerOrders(slug, page);

  if (orders.isPending)
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
    );
  if (orders.isError && !orders.data)
    return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;

  const { items, total, limit } = orders.data;
  const pages = Math.max(1, Math.ceil(total / limit));
  if (total === 0)
    return (
      <EmptyState
        title="No orders yet"
        description="Orders you place at this shop with this phone number show up here."
      />
    );

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {items.map((order) => (
          <li key={order.id}>
            <OrderCard order={order} />
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <div className="flex items-center justify-between">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Newer
          </Button>
          <p className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Older
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function OrderCard({ order }: { order: CustomerOrder }) {
  return (
    <Card className="py-4">
      <CardContent className="space-y-3 px-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">{order.orderNo}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(order.createdAt)}</p>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>
        {order.status === 'CREATED' ? (
          <p className="text-sm text-muted-foreground">Waiting for the shop.</p>
        ) : null}
        <ul className="text-sm">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>
                {item.name} × {item.qty}
              </span>
              <span>{formatPaise(item.price * item.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="flex justify-between border-t pt-2 text-sm font-semibold">
          <span>{order.paymentMode === 'COD' ? 'Total · Cash on delivery' : 'Total · Paid'}</span>
          <span>{formatPaise(order.amount)}</span>
        </div>
        <p className="text-xs text-muted-foreground">{order.address}</p>
        {order.trackingToken && !isFinalStatus(order.status) ? (
          <Button asChild className="w-full">
            <Link href={`/track/${order.trackingToken}`}>
              <MapPin /> Track order
            </Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
