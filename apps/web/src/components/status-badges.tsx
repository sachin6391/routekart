import type { OrderStatus, RiderStatus } from '@routekart/shared';
import { Badge } from '@/components/ui/badge';
import {
  ORDER_STATUS_CLASS,
  ORDER_STATUS_LABEL,
  RIDER_STATUS_CLASS,
  RIDER_STATUS_LABEL,
} from '@/lib/format';
import { cn } from '@/lib/utils';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="outline" className={cn(ORDER_STATUS_CLASS[status])}>
      {ORDER_STATUS_LABEL[status]}
    </Badge>
  );
}

export function RiderStatusBadge({ status }: { status: RiderStatus }) {
  return (
    <Badge variant="outline" className={cn('gap-1.5', RIDER_STATUS_CLASS[status])}>
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          status === 'available' && 'bg-green-500',
          status === 'busy' && 'bg-amber-500',
          status === 'offline' && 'bg-zinc-400',
        )}
      />
      {RIDER_STATUS_LABEL[status]}
    </Badge>
  );
}
