import { z } from 'zod';
import { AUTO_ASSIGN_MODES, ORDER_STATUSES, PAYMENT_MODES, RIDER_STATUSES } from './types';

// ---------- building blocks ----------

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

/** Spaces and dashes are removed, so "98765 43210" and "9876543210" are the same phone. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(
    z.string().regex(/^\+?\d{10,15}$/, 'Phone must be 10 to 15 digits, optionally starting with +'),
  );

export const passwordSchema = z.string().min(8, 'Password must be at least 8 characters').max(128);

/** GeoJSON point, coordinates [lng, lat]. */
export const geoPointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([
    z.number().min(-180).max(180), // lng
    z.number().min(-90).max(90), // lat
  ]),
});

const nameSchema = z.string().trim().min(1).max(120);
const addressSchema = z.string().trim().min(1).max(500);

// ---------- auth ----------

export const createBusinessSchema = z.object({
  business: z.object({
    name: nameSchema,
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only contain a-z, 0-9 and single dashes')
      .min(3)
      .max(60)
      .optional(),
    phone: phoneSchema,
    address: addressSchema,
    location: geoPointSchema,
  }),
  owner: z.object({
    name: nameSchema,
    phone: phoneSchema,
    password: passwordSchema,
  }),
});
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;

export const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

// ---------- riders ----------

export const createRiderSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  vehicle: z.string().trim().max(60).optional(),
  maxOrders: z.number().int().min(1).max(50).optional(),
});
export type CreateRiderInput = z.infer<typeof createRiderSchema>;

export const updateRiderSchema = z
  .object({
    name: nameSchema.optional(),
    vehicle: z.string().trim().max(60).optional(),
    maxOrders: z.number().int().min(1).max(50).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to update');
export type UpdateRiderInput = z.infer<typeof updateRiderSchema>;

export const riderStatusSchema = z.object({
  status: z.enum(RIDER_STATUSES),
});
export type RiderStatusInput = z.infer<typeof riderStatusSchema>;

// ---------- orders ----------

export const orderItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  qty: z.number().int().min(1).max(10_000),
  /** Unit price in paise (₹1 = 100). */
  price: z.number().int().min(0),
});

export const createOrderSchema = z.object({
  customer: z.object({
    name: nameSchema,
    phone: phoneSchema,
    address: addressSchema,
    location: geoPointSchema.optional(),
  }),
  items: z.array(orderItemSchema).min(1).max(200),
  paymentMode: z.enum(PAYMENT_MODES),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const assignOrderSchema = z.object({
  riderId: objectIdSchema,
});
export type AssignOrderInput = z.infer<typeof assignOrderSchema>;

export const changeOrderStatusSchema = z.object({
  to: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(500).optional(),
});
export type ChangeOrderStatusInput = z.infer<typeof changeOrderStatusSchema>;

// ---------- proof of delivery ----------

export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LOCK_MINUTES = 15;

const deliverCommon = {
  /** Where the rider is at the moment of delivery. */
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** Required (true) for COD orders. */
  codCollected: z.boolean().optional(),
};

export const deliverOrderSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('otp'),
    otp: z.string().regex(/^\d{4}$/, 'The OTP has 4 digits'),
    ...deliverCommon,
  }),
  z.object({
    method: z.literal('photo'),
    photoUrl: z.string().url().max(500),
    note: z
      .string()
      .trim()
      .min(3, 'Write what happened, e.g. "Customer not answering, left with guard"')
      .max(500),
    ...deliverCommon,
  }),
]);
export type DeliverOrderInput = z.infer<typeof deliverOrderSchema>;

export interface DeliverOrderResult<TOrder> {
  order: TOrder;
  farDelivery: boolean;
  /** Null when the order has no customer pin. */
  distanceMeters: number | null;
}

/** GET /uploads/signature: everything the phone needs for one signed Cloudinary upload. */
export interface UploadSignature {
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
}

export const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  /** "true": only orders with a flag (e.g. far delivery). */
  flagged: z.enum(['true']).optional(),
  /** "true": only orders that auto-assign could not place. */
  needsManualAssign: z.enum(['true']).optional(),
  riderId: objectIdSchema.optional(),
  /** A calendar day in India time, YYYY-MM-DD. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const idParamSchema = z.object({ id: objectIdSchema });

// ---------- business settings ----------

export const updateSettingsSchema = z
  .object({
    autoAssign: z.enum(AUTO_ASSIGN_MODES),
    assignRadiusKm: z.number().min(0.5).max(50),
    loadWeight: z.number().min(0).max(20),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one setting to change');
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
