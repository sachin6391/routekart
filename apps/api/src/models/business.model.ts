import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions, pointSchema } from './common';

const businessSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    location: { type: pointSchema, required: true },
  },
  { timestamps: true, toJSON: jsonOptions },
);

export type Business = InferSchemaType<typeof businessSchema>;
export type BusinessDocument = HydratedDocument<Business>;
export const BusinessModel = model('Business', businessSchema);
