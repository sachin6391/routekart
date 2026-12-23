import { model, Schema } from 'mongoose';

/** Per-business sequences, e.g. key "order" for RK-1001, RK-1002, ... */
const counterSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
  key: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

counterSchema.index({ businessId: 1, key: 1 }, { unique: true });

export const CounterModel = model('Counter', counterSchema);
