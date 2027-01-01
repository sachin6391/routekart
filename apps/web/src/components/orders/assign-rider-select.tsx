'use client';

import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAssignOrder } from '@/hooks/use-orders';
import { isAssignable, useRiders } from '@/hooks/use-riders';
import type { Order } from '@/lib/types';

/** Lists only riders who are available and have room for one more order. */
export function AssignRiderSelect({ order, className }: { order: Order; className?: string }) {
  const riders = useRiders();
  const assign = useAssignOrder();
  const available = (riders.data ?? []).filter(isAssignable);

  const onAssign = (riderId: string) => {
    const rider = available.find((r) => r.id === riderId);
    assign.mutate(
      { orderId: order.id, riderId },
      { onSuccess: () => toast.success(`${order.orderNo} assigned to ${rider?.name ?? 'rider'}`) },
    );
  };

  const placeholder = riders.isPending
    ? 'Loading riders…'
    : available.length === 0
      ? 'No rider available'
      : assign.isPending
        ? 'Assigning…'
        : 'Assign rider';

  return (
    <Select value="" onValueChange={onAssign} disabled={available.length === 0 || assign.isPending}>
      <SelectTrigger
        size="sm"
        className={className ?? 'w-40'}
        aria-label={`Assign a rider to ${order.orderNo}`}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {available.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.name} · {r.activeOrders}/{r.maxOrders}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
