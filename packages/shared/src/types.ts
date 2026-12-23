export const ROLES = ['owner', 'dispatcher', 'rider'] as const;
export type Role = (typeof ROLES)[number];

export const ORDER_STATUSES = [
  'CREATED',
  'ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_MODES = ['COD', 'PREPAID'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const RIDER_STATUSES = ['offline', 'available', 'busy'] as const;
export type RiderStatus = (typeof RIDER_STATUSES)[number];

/** GeoJSON point. coordinates are [lng, lat], never [lat, lng]. */
export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number];
}

/** Dates are ISO strings as they arrive over JSON. Money is integer paise. */
export interface Business {
  id: string;
  name: string;
  slug: string;
  phone: string;
  address: string;
  location: GeoPoint;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  businessId: string;
  name: string;
  phone: string;
  role: Role;
}

export interface Rider {
  id: string;
  userId: string;
  businessId: string;
  status: RiderStatus;
  lastLocation?: GeoPoint;
  lastSeenAt?: string;
  activeOrders: number;
  maxOrders: number;
  vehicle?: string;
}

export interface Customer {
  name: string;
  phone: string;
  address: string;
  location?: GeoPoint;
}

export interface OrderItem {
  name: string;
  qty: number;
  /** Unit price in paise (₹1 = 100). */
  price: number;
}

export interface StatusHistoryEntry {
  /** Missing on the first entry, when the order is created. */
  from?: OrderStatus;
  to: OrderStatus;
  /** userId of whoever made the change. */
  by: string;
  at: string;
  note?: string;
}

export interface Order {
  id: string;
  businessId: string;
  orderNo: string;
  customer: Customer;
  items: OrderItem[];
  /** Total in paise, computed from items. */
  amount: number;
  paymentMode: PaymentMode;
  status: OrderStatus;
  riderId?: string;
  statusHistory: StatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}
