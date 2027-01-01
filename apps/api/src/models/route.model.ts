import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions } from './common';

const stopSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    orderNo: { type: String, required: true },
    seq: { type: Number, required: true },
    lat: { type: Number },
    lng: { type: Number },
    etaMinutes: { type: Number },
  },
  { _id: false, id: false },
);

/** A rider's planned visiting order for today (IST date), recomputed when their orders change. */
const routeSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    riderId: { type: Schema.Types.ObjectId, ref: 'Rider', required: true },
    /** YYYY-MM-DD in India time. */
    date: { type: String, required: true },
    start: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
      kind: { type: String, enum: ['rider', 'shop'], required: true },
    },
    stops: { type: [stopSchema], default: [] },
    totalDistanceKm: { type: Number, required: true },
    totalMinutes: { type: Number, required: true },
    distanceSource: { type: String, enum: ['ors', 'estimate'], required: true },
    computedAt: { type: Date, required: true },
    /** The orders and statuses the route was computed for; a different one means it is stale. */
    signature: { type: String, required: true },
  },
  { timestamps: true, toJSON: jsonOptions },
);

routeSchema.index({ businessId: 1, riderId: 1, date: 1 }, { unique: true });

export type Route = InferSchemaType<typeof routeSchema>;
export type RouteDocument = HydratedDocument<Route>;
export const RouteModel = model('Route', routeSchema);
