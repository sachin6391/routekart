import { z } from 'zod';
import { ORDER_STATUSES, PAYMENT_MODES, RIDER_STATUSES } from './types';

// ---------- building blocks ----------

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

/** Spaces and dashes are removed, so "98765 43210" and "9876543210" are the same phone. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Phone must be 10 to 15 digits, optionally starting with +'));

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

export const listOrdersQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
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
