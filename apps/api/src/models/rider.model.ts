import { RIDER_STATUSES } from '@routekart/shared';
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions, pointSchema } from './common';

const riderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    status: { type: String, enum: RIDER_STATUSES, default: 'offline', required: true },
    lastLocation: { type: pointSchema, required: false },
    lastSeenAt: { type: Date },
    activeOrders: { type: Number, default: 0, min: 0, required: true },
    maxOrders: { type: Number, default: 5, min: 1, required: true },
    vehicle: { type: String, trim: true },
  },
  { timestamps: true, toJSON: jsonOptions },
);

riderSchema.index({ lastLocation: '2dsphere' });
riderSchema.index({ businessId: 1, status: 1 });

export type Rider = InferSchemaType<typeof riderSchema>;
export type RiderDocument = HydratedDocument<Rider>;
export const RiderModel = model('Rider', riderSchema);
