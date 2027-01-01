import { model, Schema, type InferSchemaType } from 'mongoose';
import { pointSchema } from './common';

export const LOCATION_HISTORY_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Location history, a MongoDB time-series collection. At most one ping per rider per
 * 30 seconds is written here (see location.service). Documents expire after 30 days.
 */
const locationPingSchema = new Schema(
  {
    recordedAt: { type: Date, required: true },
    meta: {
      riderId: { type: Schema.Types.ObjectId, ref: 'Rider', required: true },
      businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    },
    location: { type: pointSchema, required: true },
    speed: { type: Number },
    heading: { type: Number },
    battery: { type: Number },
    accuracy: { type: Number },
  },
  {
    collection: 'locationPings',
    versionKey: false,
    timeseries: { timeField: 'recordedAt', metaField: 'meta', granularity: 'seconds' },
    expireAfterSeconds: LOCATION_HISTORY_TTL_SECONDS,
  },
);

locationPingSchema.index({ 'meta.businessId': 1, 'meta.riderId': 1, recordedAt: -1 });

export type LocationPingDoc = InferSchemaType<typeof locationPingSchema>;
export const LocationPingModel = model('LocationPing', locationPingSchema);
