import type { OrderStatus, RiderStatus } from '@routekart/shared';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** Money is stored in paise; ₹1 = 100. */
export const formatPaise = (paise: number): string => rupees.format(paise / 100);

export const rupeesToPaise = (rupees: number): number => Math.round(rupees * 100);

const dateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  CREATED: 'Created',
  ASSIGNED: 'Assigned',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

export const ORDER_STATUS_CLASS: Record<OrderStatus, string> = {
  CREATED: 'bg-slate-100 text-slate-700 border-slate-200',
  ASSIGNED: 'bg-blue-50 text-blue-700 border-blue-200',
  PICKED_UP: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  OUT_FOR_DELIVERY: 'bg-amber-50 text-amber-800 border-amber-200',
  DELIVERED: 'bg-green-50 text-green-700 border-green-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  CANCELLED: 'bg-zinc-100 text-zinc-500 border-zinc-200 line-through',
};

export const RIDER_STATUS_LABEL: Record<RiderStatus, string> = {
  offline: 'Offline',
  available: 'Available',
  busy: 'Busy',
};

export const RIDER_STATUS_CLASS: Record<RiderStatus, string> = {
  offline: 'bg-zinc-100 text-zinc-600 border-zinc-200',
  available: 'bg-green-50 text-green-700 border-green-200',
  busy: 'bg-amber-50 text-amber-800 border-amber-200',
};
