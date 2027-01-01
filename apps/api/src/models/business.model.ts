import { AUTO_ASSIGN_MODES } from '@routekart/shared';
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions, pointSchema } from './common';

const businessSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    location: { type: pointSchema, required: true },
    settings: {
      /** The rider must enter the customer's OTP to deliver (used from Phase 3B). */
      otpRequired: { type: Boolean, default: true },
      /** The rider may deliver with a photo and a note instead of the OTP. */
      allowPhotoProof: { type: Boolean, default: true },
      /** Deliveries farther than this from the customer's pin are flagged. */
      deliveryRadiusMeters: { type: Number, default: 200, min: 10 },
      /** off | suggest | auto (assign right after an order is created). */
      autoAssign: { type: String, enum: AUTO_ASSIGN_MODES, default: 'off' },
      /** Only riders this close to the shop are suggested. */
      assignRadiusKm: { type: Number, default: 5, min: 0.5 },
      /** Score = distance km + loadWeight × active orders. */
      loadWeight: { type: Number, default: 1.5, min: 0 },
    },
  },
  { timestamps: true, toJSON: jsonOptions },
);

export type Business = InferSchemaType<typeof businessSchema>;
export type BusinessDocument = HydratedDocument<Business>;
export const BusinessModel = model('Business', businessSchema);
