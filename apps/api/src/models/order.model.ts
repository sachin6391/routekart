import { ORDER_STATUSES, PAYMENT_MODES } from '@routekart/shared';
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
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
    note: { type: String },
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
  },
  { timestamps: true, toJSON: jsonOptions },
);

orderSchema.index({ businessId: 1, status: 1, createdAt: -1 });
orderSchema.index({ businessId: 1, orderNo: 1 }, { unique: true });
orderSchema.index({ businessId: 1, riderId: 1, status: 1 });

export type Order = InferSchemaType<typeof orderSchema>;
export type OrderDocument = HydratedDocument<Order>;
export const OrderModel = model('Order', orderSchema);
