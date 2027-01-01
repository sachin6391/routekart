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

/** "20 s ago", "5 min ago", "3 h ago", or a date. */
export function formatAgo(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return formatDateTime(iso);
}

/** Speed from the API is in m/s. */
export const formatSpeedKmh = (metresPerSecond: number | null): string =>
  metresPerSecond === null ? '–' : `${Math.round(metresPerSecond * 3.6)} km/h`;

export const formatBattery = (battery: number | null): string =>
  battery === null ? '–' : `${Math.round(battery)}%`;

/** Marker and dot colours on the live map. */
export const RIDER_STATUS_COLOR: Record<RiderStatus, string> = {
  available: '#16a34a',
  busy: '#ea580c',
  offline: '#71717a',
};

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "4:32 PM" (IST). */
export const formatTime = (iso: string): string => time.format(new Date(iso)).toUpperCase();
