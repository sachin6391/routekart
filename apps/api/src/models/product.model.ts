import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions } from './common';

/** An item on the shop's customer page. Orders copy its name and price, so it can change freely. */
const productSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String },
    price: { type: Number, required: true, min: 1 }, // paise
    available: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, toJSON: jsonOptions },
);
productSchema.index({ businessId: 1, name: 1 });

export type ProductRecord = InferSchemaType<typeof productSchema>;
export type ProductDocument = HydratedDocument<ProductRecord>;
export const ProductModel = model('Product', productSchema);
