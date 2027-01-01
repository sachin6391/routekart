'use client';

import type { OrderStatus } from '@routekart/shared';
import { ChevronLeft, ChevronRight, Flag, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { AssignRiderSelect } from '@/components/orders/assign-rider-select';
import { NewOrderDialog } from '@/components/orders/new-order-dialog';
import { OrderDrawer } from '@/components/orders/order-drawer';
import { SuggestRidersButton } from '@/components/orders/suggest-riders';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import { OrderStatusBadge } from '@/components/status-badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  CustomerOrderBadge,
  FarDeliveryBadge,
  NeedsAssignBadge,
} from '@/components/orders/proof-section';
import { useOrderEvents, useOrders, type OrderFilters } from '@/hooks/use-orders';
import { useRiders } from '@/hooks/use-riders';
import { formatDateTime, formatPaise } from '@/lib/format';
import type { Order, RiderRow } from '@/lib/types';

const PAGE_SIZE = 20;
const ALL = 'ALL';
const TABS: { value: OrderStatus | typeof ALL; label: string }[] = [
  { value: ALL, label: 'All' },
  { value: 'CREATED', label: 'Created' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for delivery' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'FAILED', label: 'Failed' },
];

/** The last two parts of the address, usually the area and city. */
const shortAddress = (address: string) => address.split(',').slice(-2).join(',').trim() || address;

function RiderCell({ order, riders }: { order: Order; riders: RiderRow[] | undefined }) {
  if (order.status === 'CREATED') {
    // Stop clicks reaching the row, which would open the drawer.
    return (
      <div
        className="flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <AssignRiderSelect order={order} />
        <SuggestRidersButton order={order} />
      </div>
    );
  }
  const rider = riders?.find((r) => r.id === order.riderId);
  return <span>{rider?.name ?? (order.riderId ? 'Rider' : '—')}</span>;
}

function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="flex items-center justify-between gap-4 pt-4 text-sm">
      <p className="text-muted-foreground">
        {total} order{total === 1 ? '' : 's'} · page {page} of {pages}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft /> Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

export default function OrdersPage() {
  const [tab, setTab] = useState<OrderStatus | typeof ALL>(ALL);
  const [riderId, setRiderId] = useState<string>(ALL);
  const [date, setDate] = useState('');
  const [flagged, setFlagged] = useState(false);
  const [page, setPage] = useState(1);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const filters: OrderFilters = {
    status: tab === ALL ? undefined : tab,
    riderId: riderId === ALL ? undefined : riderId,
    date: date || undefined,
    flagged: flagged ? 'true' : undefined,
    page,
    limit: PAGE_SIZE,
  };
  const orders = useOrders(filters);
  const riders = useRiders();
  useOrderEvents();
  const hasFilters = tab !== ALL || riderId !== ALL || date !== '' || flagged;

  // Any filter change goes back to page 1.
  const withPageReset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const clearFilters = () => {
    setTab(ALL);
    setRiderId(ALL);
    setDate('');
    setFlagged(false);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Orders"
        description="Create, assign and track deliveries."
        actions={<NewOrderDialog />}
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <Tabs
          value={tab}
          onValueChange={(v) => withPageReset(setTab)(v as OrderStatus | typeof ALL)}
        >
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <TabsList>
              {TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
        </Tabs>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="filter-rider" className="text-xs text-muted-foreground">
              Rider
            </Label>
            <Select value={riderId} onValueChange={withPageReset(setRiderId)}>
              <SelectTrigger id="filter-rider" size="sm" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All riders</SelectItem>
                {riders.data?.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="filter-date" className="text-xs text-muted-foreground">
              Date
            </Label>
            <Input
              id="filter-date"
              type="date"
              className="h-8 w-40"
              value={date}
              onChange={(e) => withPageReset(setDate)(e.target.value)}
            />
          </div>
          <Button
            variant={flagged ? 'destructive' : 'outline'}
            size="sm"
            aria-pressed={flagged}
            onClick={() => withPageReset(setFlagged)(!flagged)}
          >
            <Flag /> Flagged
          </Button>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X /> Clear
            </Button>
          ) : null}
        </div>
      </div>

      {orders.isPending ? (
        <TableSkeleton columns={8} />
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data.items.length === 0 ? (
        hasFilters ? (
          <EmptyState
            title="No orders match these filters"
            action={
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No orders yet. Create your first order"
            description="Orders you create show up here for assigning and tracking."
            action={
              <NewOrderDialog
                trigger={
                  <Button>
                    <Plus /> New order
                  </Button>
                }
              />
            }
          />
        )
      ) : (
        <>
          <div
            className={
              orders.isPlaceholderData
                ? 'rounded-lg border opacity-60 transition-opacity'
                : 'rounded-lg border'
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Area</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Rider</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.data.items.map((order) => (
                  <TableRow
                    key={order.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => setOpenOrderId(order.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenOrderId(order.id);
                      }
                    }}
                    aria-label={`Open order ${order.orderNo}`}
                  >
                    <TableCell className="font-medium">{order.orderNo}</TableCell>
                    <TableCell>{order.customer.name}</TableCell>
                    <TableCell
                      className="max-w-48 truncate text-muted-foreground"
                      title={order.customer.address}
                    >
                      {shortAddress(order.customer.address)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPaise(order.amount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{order.paymentMode}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <OrderStatusBadge status={order.status} />
                        <CustomerOrderBadge order={order} />
                        <FarDeliveryBadge order={order} />
                        <NeedsAssignBadge order={order} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <RiderCell order={order} riders={riders.data} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(order.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={page} total={orders.data.total} onPage={setPage} />
        </>
      )}

      <OrderDrawer orderId={openOrderId} onClose={() => setOpenOrderId(null)} />
    </>
  );
}
