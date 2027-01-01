import type { OrderStatus } from '@routekart/shared';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

/** Money from the API is in paise; ₹1 = 100. */
export const formatPaise = (paise: number): string => rupees.format(paise / 100);

const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
const dateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export const formatTime = (iso: string): string => time.format(new Date(iso));
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

/** English / Hinglish, as riders say it. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  CREATED: 'New',
  ASSIGNED: 'To pick up / Uthana hai',
  PICKED_UP: 'Picked up / Utha liya',
  OUT_FOR_DELIVERY: 'On the way / Raaste mein',
  DELIVERED: 'Delivered / De diya',
  FAILED: 'Failed / Nahi hua',
  CANCELLED: 'Cancelled / Cancel',
};

export const STATUS_COLOR: Record<OrderStatus, { bg: string; text: string }> = {
  CREATED: { bg: '#E4E4E7', text: '#27272A' },
  ASSIGNED: { bg: '#DBEAFE', text: '#1E3A8A' },
  PICKED_UP: { bg: '#E0E7FF', text: '#312E81' },
  OUT_FOR_DELIVERY: { bg: '#FEF3C7', text: '#78350F' },
  DELIVERED: { bg: '#DCFCE7', text: '#14532D' },
  FAILED: { bg: '#FEE2E2', text: '#7F1D1D' },
  CANCELLED: { bg: '#E4E4E7', text: '#52525B' },
};

/** "20 s ago", "5 min ago", or a time; "never" for null. */
export function formatAgo(ms: number | null, now: number): string {
  if (ms === null) return 'never';
  const seconds = Math.max(0, Math.round((now - ms) / 1000));
  if (seconds < 60) return `${seconds} s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  return formatTime(new Date(ms).toISOString());
}
