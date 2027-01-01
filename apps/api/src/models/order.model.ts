import { ORDER_STATUSES, PAYMENT_MODES, PROOF_METHODS } from '@routekart/shared';
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions, pointSchema } from './common';

const orderItemSchema = new Schema(
  {
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 }, // paise
  },
  { _id: false, id: false },
);

const statusHistorySchema = new Schema(
  {
    from: { type: String, enum: ORDER_STATUSES }, // missing on the creation entry
    to: { type: String, enum: ORDER_STATUSES, required: true },
    by: { type: Schema.Types.ObjectId, ref: 'User' }, // missing when RouteKart did it
    auto: { type: Boolean },
    at: { type: Date, required: true },
    note: { type: String },
  },
  { _id: false, id: false },
);

const proofSchema = new Schema(
  {
    method: { type: String, enum: PROOF_METHODS, required: true },
    photoUrl: { type: String },
    note: { type: String },
    riderLocation: { type: pointSchema, required: true },
    distanceMeters: { type: Number },
    codCollected: { type: Boolean },
    verifiedAt: { type: Date, required: true },
  },
  { _id: false, id: false },
);

const orderSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    orderNo: { type: String, required: true },
    customer: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      address: { type: String, required: true },
      location: { type: pointSchema, required: false },
    },
    items: { type: [orderItemSchema], required: true },
    amount: { type: Number, required: true, min: 0 }, // paise
    paymentMode: { type: String, enum: PAYMENT_MODES, required: true },
    status: { type: String, enum: ORDER_STATUSES, required: true, default: 'CREATED' },
    riderId: { type: Schema.Types.ObjectId, ref: 'Rider' },
    statusHistory: { type: [statusHistorySchema], default: [] },
    /** Key of the public tracking link. Missing on orders made before Phase 3A. */
    trackingToken: { type: String },
    /** bcrypt hash of the 4-digit delivery OTP. Never sent to any client. */
    otpHash: { type: String, select: false },
    otpAttempts: { type: Number, default: 0 },
    otpLockedUntil: { type: Date },
    /** How the delivery was proved (Phase 3B). Missing if staff marked it delivered. */
    proof: { type: proofSchema, required: false },
    flags: {
      farDelivery: { type: Boolean },
    },
    /** Auto-assign found no rider after all its tries. Cleared when someone assigns it. */
    needsManualAssign: { type: Boolean },
    /** 'customer' when placed on the shop's customer page. */
    source: { type: String, enum: ['customer'] },
    /** The customer page's id for this order, so a repeated request cannot order twice. */
    requestId: { type: String },
  },
  {
    timestamps: true,
    toJSON: {
      ...jsonOptions,
      transform: (doc: unknown, ret: Record<string, unknown>) => {
        jsonOptions.transform(doc, ret);
        // OTP state stays on the server, even for owners.
        delete ret.otpHash;
        delete ret.otpAttempts;
        delete ret.otpLockedUntil;
        delete ret.requestId;
        return ret;
      },
    },
  },
);

orderSchema.index({ businessId: 1, status: 1, createdAt: -1 });
orderSchema.index({ businessId: 1, orderNo: 1 }, { unique: true });
orderSchema.index({ businessId: 1, riderId: 1, status: 1 });
orderSchema.index({ businessId: 1, 'customer.phone': 1, createdAt: -1 });
orderSchema.index({ businessId: 1, 'flags.farDelivery': 1, createdAt: -1 });
orderSchema.index(
  { businessId: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } },
);
// Unique, but only where set (older orders have no token).
orderSchema.index(
  { trackingToken: 1 },
  { unique: true, partialFilterExpression: { trackingToken: { $type: 'string' } } },
);

export type Order = InferSchemaType<typeof orderSchema>;
export type OrderDocument = HydratedDocument<Order>;
export const OrderModel = model('Order', orderSchema);
