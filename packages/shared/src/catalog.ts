import { z } from 'zod';
import { geoPointSchema, objectIdSchema } from './schemas';

/** The items a shop sells on its customer page, and ordering them. */

// ---------- items (staff) ----------

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  /** Pack size or a short note, e.g. "500 g, eggless". */
  description: z.string().trim().max(200).optional(),
  /** Paise (₹1 = 100). */
  price: z.number().int().min(1, 'Enter a price').max(100_000_000),
  /** False hides the item from customers, e.g. when it is out of stock. */
  available: z.boolean().optional(),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Send at least one field to update');
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export interface Product {
  id: string;
  name: string;
  description?: string;
  price: number;
  available: boolean;
}

// ---------- ordering (customers) ----------

export const MAX_QTY_PER_ITEM = 50;
/** Orders one customer may have waiting for the shop at a time. */
export const MAX_WAITING_ORDERS = 5;

/** What customers see: only available items. */
export interface PublicProduct {
  id: string;
  name: string;
  description: string | null;
  price: number;
}

export const placeOrderSchema = z.object({
  /** Made by the page for each order. Sending the same one again returns the same order. */
  requestId: z.string().regex(/^[A-Za-z0-9-]{16,64}$/),
  name: z.string().trim().min(1, 'Enter your name').max(120),
  address: z.string().trim().min(5, 'Enter your full address').max(500),
  location: geoPointSchema.optional(),
  items: z
    .array(
      z.object({
        productId: objectIdSchema,
        qty: z.number().int().min(1).max(MAX_QTY_PER_ITEM),
      }),
    )
    .min(1, 'Your cart is empty')
    .max(50)
    .refine(
      (items) => new Set(items.map((i) => i.productId)).size === items.length,
      'Each item may appear only once',
    ),
  /**
   * The total the customer saw, in paise. Prices always come from the shop's items; if the real
   * total differs, the order is refused so nobody pays a price they did not see.
   */
  expectedAmount: z.number().int().min(0),
});
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
