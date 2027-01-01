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
export interface BusinessSettings {
  /** The customer gets a delivery OTP by SMS. Default true. */
  otpRequired: boolean;
  /** A rider may deliver with a photo and a note instead of the OTP. Default true. */
  allowPhotoProof: boolean;
  /** Deliveries farther than this from the customer's pin are flagged. Default 200. */
  deliveryRadiusMeters: number;
  /** off: assign by hand. suggest: show the best riders. auto: assign on create. Default off. */
  autoAssign: AutoAssignMode;
  /** Riders farther than this from the shop are not suggested. Default 5. */
  assignRadiusKm: number;
  /** Score = distance in km + loadWeight × active orders. Default 1.5. */
  loadWeight: number;
}

export const AUTO_ASSIGN_MODES = ['off', 'suggest', 'auto'] as const;
export type AutoAssignMode = (typeof AUTO_ASSIGN_MODES)[number];

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  otpRequired: true,
  allowPhotoProof: true,
  deliveryRadiusMeters: 200,
  autoAssign: 'off',
  assignRadiusKm: 5,
  loadWeight: 1.5,
};

export const PROOF_METHODS = ['otp', 'photo'] as const;
export type ProofMethod = (typeof PROOF_METHODS)[number];

/** How a delivery was proved. Missing on orders delivered before Phase 3B or marked by staff. */
export interface DeliveryProof {
  method: ProofMethod;
  photoUrl?: string;
  note?: string;
  /** Where the rider was when they delivered. */
  riderLocation: GeoPoint;
  /** Straight-line distance to the customer's pin; missing if the order has no pin. */
  distanceMeters?: number;
  /** COD orders only: the rider confirmed the cash. */
  codCollected?: boolean;
  verifiedAt: string;
}

export interface OrderFlags {
  /** Delivered farther than the business's deliveryRadiusMeters from the customer's pin. */
  farDelivery?: boolean;
}

export interface Business {
  id: string;
  name: string;
  slug: string;
  phone: string;
  address: string;
  location: GeoPoint;
  createdAt: string;
  updatedAt: string;
  /** Missing on businesses created before Phase 3A; read it as the defaults. */
  settings?: BusinessSettings;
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
  /** userId of whoever made the change. Missing when RouteKart did it (auto-assign). */
  by?: string;
  /** True when RouteKart made the change by itself (auto-assign job). */
  auto?: boolean;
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
  /** Key of the public tracking link /track/<token>. Missing on orders created before Phase 3A. */
  trackingToken?: string;
  proof?: DeliveryProof;
  flags?: OrderFlags;
  /** Auto-assign found no rider after all its tries: someone must assign it by hand. */
  needsManualAssign?: boolean;
  /** 'customer': placed by the customer on the shop's page. Missing when staff made it. */
  source?: 'customer';
}

// ---------- auto-assign and routes (Phase 4) ----------

/** A rider suggested for an order (GET /orders/:id/suggest-riders). Lower score is better. */
export interface RiderSuggestion {
  riderId: string;
  name: string;
  /** Road distance from the rider to the shop (estimated if the routing API is down). */
  distanceKm: number;
  /** Minutes from the rider to the shop. */
  minutes: number;
  activeOrders: number;
  maxOrders: number;
  score: number;
}

export interface RouteStop {
  orderId: string;
  orderNo: string;
  /** 1, 2, 3… in visiting order. */
  seq: number;
  /** Customer pin; null if the order has none (such stops go last, without an ETA). */
  lat: number | null;
  lng: number | null;
  /** Minutes from now until the rider reaches this stop; null without a pin. */
  etaMinutes: number | null;
}

/** A rider's planned visiting order for their active orders. */
export interface RiderRoute {
  riderId: string;
  /** Where the route starts: the rider's location, or the shop if nothing is picked up yet. */
  start: { lat: number; lng: number; kind: 'rider' | 'shop' };
  stops: RouteStop[];
  totalDistanceKm: number;
  totalMinutes: number;
  /** 'ors' when road distances came from OpenRouteService, 'estimate' for straight-line × 1.3. */
  distanceSource: 'ors' | 'estimate';
  computedAt: string;
}
