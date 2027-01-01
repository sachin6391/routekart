'use client';

import { Camera, KeyRound, MapPin, TriangleAlert, UserX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/format';
import type { Order } from '@/lib/types';

/** "850 m" or "1.4 km". */
export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

/** Red badge for an order delivered far from the customer's pin. */
export function FarDeliveryBadge({ order }: { order: Order }) {
  if (!order.flags?.farDelivery) return null;
  const distance = order.proof?.distanceMeters;
  return (
    <Badge className="gap-1 border-red-200 bg-red-600 text-white">
      <TriangleAlert className="size-3" aria-hidden />
      Far delivery{distance !== undefined ? `: ${formatDistance(distance)} away` : ''}
    </Badge>
  );
}

/** Auto-assign found no rider after all its tries. */
/** Placed by the customer and still waiting: assign a rider to accept it, or cancel it. */
export function CustomerOrderBadge({ order }: { order: Order }) {
  if (order.source !== 'customer' || order.status !== 'CREATED') return null;
  return <Badge className="border-blue-300 bg-blue-100 text-blue-900">From customer</Badge>;
}

export function NeedsAssignBadge({ order }: { order: Order }) {
  if (!order.needsManualAssign || order.status !== 'CREATED') return null;
  return (
    <Badge className="gap-1 border-amber-300 bg-amber-100 text-amber-900">
      <UserX className="size-3" aria-hidden />
      Needs manual assign
    </Badge>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ProofPhoto({ url, orderNo }: { url: string; orderNo: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="w-fit overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label="Open the delivery photo"
        >
          {/* A Cloudinary URL we checked on the API; next/image would need the host configured. */}
          <img
            src={url}
            alt={`Delivery photo for ${orderNo}`}
            className="h-32 w-auto object-cover"
          />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Delivery photo · {orderNo}</DialogTitle>
          <DialogDescription>Taken by the rider at delivery.</DialogDescription>
        </DialogHeader>
        <img
          src={url}
          alt={`Delivery photo for ${orderNo}`}
          className="max-h-[75vh] w-full rounded-md object-contain"
        />
        <a href={url} target="_blank" rel="noreferrer" className="text-sm underline">
          Open full size
        </a>
      </DialogContent>
    </Dialog>
  );
}

/** How the delivery was proved. Shown once the order is delivered. */
export function ProofDetails({ order }: { order: Order }) {
  const { proof } = order;
  if (!proof) {
    return (
      <p className="text-sm text-muted-foreground">
        No proof: marked delivered by staff, not with the rider’s OTP or photo.
      </p>
    );
  }
  const [lng, lat] = proof.riderLocation.coordinates;
  return (
    <div className="grid gap-3 text-sm">
      <FarDeliveryBadge order={order} />
      <dl className="grid gap-1.5">
        <Row label="Method">
          <span className="inline-flex items-center gap-1.5 font-medium">
            {proof.method === 'otp' ? (
              <>
                <KeyRound className="size-3.5" aria-hidden /> Customer OTP
              </>
            ) : (
              <>
                <Camera className="size-3.5" aria-hidden /> Photo (no OTP)
              </>
            )}
          </span>
        </Row>
        <Row label="Time">{formatDateTime(proof.verifiedAt)}</Row>
        <Row label="From customer">
          {proof.distanceMeters !== undefined ? (
            <span className={order.flags?.farDelivery ? 'font-medium text-destructive' : undefined}>
              {formatDistance(proof.distanceMeters)}
            </span>
          ) : (
            <span className="text-muted-foreground">Unknown (no customer pin)</span>
          )}
        </Row>
        <Row label="Rider was at">
          <a
            href={`https://www.google.com/maps?q=${lat},${lng}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:underline"
          >
            <MapPin className="size-3.5" aria-hidden /> Open in Maps
          </a>
        </Row>
        {proof.codCollected ? <Row label="Cash">Collected by rider</Row> : null}
        {proof.note ? <Row label="Rider note">“{proof.note}”</Row> : null}
      </dl>
      {proof.photoUrl ? <ProofPhoto url={proof.photoUrl} orderNo={order.orderNo} /> : null}
    </div>
  );
}
