'use client';

import { RIDER_STATUSES, type RiderStatus } from '@routekart/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app-shell';
import { AddRiderDialog } from '@/components/riders/add-rider-dialog';
import { EditRiderDialog } from '@/components/riders/edit-rider-dialog';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import { RiderStatusBadge } from '@/components/status-badges';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useRiders, useSetRiderStatus } from '@/hooks/use-riders';
import { RIDER_STATUS_LABEL } from '@/lib/format';
import type { RiderRow } from '@/lib/types';

function StatusSelect({ rider }: { rider: RiderRow }) {
  const setStatus = useSetRiderStatus();
  const onChange = (status: string) =>
    setStatus.mutate(
      { id: rider.id, status: status as RiderStatus },
      {
        onSuccess: () =>
          toast.success(
            `${rider.name ?? 'Rider'} is now ${RIDER_STATUS_LABEL[status as RiderStatus].toLowerCase()}`,
          ),
      },
    );

  return (
    <Select value={rider.status} onValueChange={onChange} disabled={setStatus.isPending}>
      <SelectTrigger
        size="sm"
        className="border-none px-1 shadow-none"
        aria-label={`Status of ${rider.name ?? 'rider'}`}
      >
        <RiderStatusBadge status={rider.status} />
      </SelectTrigger>
      <SelectContent>
        {RIDER_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {RIDER_STATUS_LABEL[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function RidersPage() {
  const riders = useRiders();
  const [editing, setEditing] = useState<RiderRow | null>(null);

  return (
    <>
      <PageHeader
        title="Riders"
        description="The people who deliver your orders."
        actions={<AddRiderDialog />}
      />

      {riders.isPending ? (
        <TableSkeleton columns={5} />
      ) : riders.isError ? (
        <ErrorState error={riders.error} onRetry={() => void riders.refetch()} />
      ) : riders.data.length === 0 ? (
        <EmptyState
          title="No riders yet. Add your first rider"
          description="Riders get a login for the RouteKart rider app."
          action={
            <AddRiderDialog
              trigger={
                <Button>
                  <Plus /> Add rider
                </Button>
              }
            />
          }
        />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Active orders</TableHead>
                <TableHead>Vehicle</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {riders.data.map((rider) => (
                <TableRow key={rider.id}>
                  <TableCell className="font-medium">{rider.name ?? '—'}</TableCell>
                  <TableCell>
                    <a href={`tel:${rider.phone}`} className="hover:underline">
                      {rider.phone}
                    </a>
                  </TableCell>
                  <TableCell>
                    <StatusSelect rider={rider} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rider.activeOrders} / {rider.maxOrders}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{rider.vehicle || '—'}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(rider)}
                      aria-label={`Edit ${rider.name ?? 'rider'}`}
                    >
                      <Pencil />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <EditRiderDialog rider={editing} onClose={() => setEditing(null)} />
    </>
  );
}
